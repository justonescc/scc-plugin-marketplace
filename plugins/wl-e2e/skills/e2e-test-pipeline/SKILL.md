---
name: e2e-test-pipeline
description: Use when the user asks to run existing Playwright E2E tests, create a Playwright E2E test plan, generate E2E test files, or heal failing E2E tests for a web module (e.g. a business CRUD module under src/views), or asks for the complete E2E pipeline 测试计划+生成测试+修复 with three-pass verification (检查3次). Requires project config .claude/playwright-test.config.yaml in the working directory (run /wl-e2e:init first if missing).
---

# E2E Test Pipeline（Linkage Miner → Planner → Generator → Healer）

## Overview

四个专家子代理**严格串行**执行（共用一个有头 chromium 会话，绝不能并行），每个阶段结束时做**三轮检查**。核心教训（实测来源：2026-09 采购类合同模块全流程首批试点）：子代理流在浏览器重页面上会停滞，下述防停滞纪律是强制的，不是建议。

「三轮」按阶段含义不同：**计划**三轮 = 三项内容检查（覆盖度/定位器/依赖）；**代码**三轮 = 三项内容检查（tsc/API 核对/陷阱）；**修复**三轮 = 三次独立的全量运行验证。

**关联需求覆盖（用户已固化的优先级规则）**：PRD 里的逻辑/联动（REQ）优先做成用例；PRD 未覆盖的逻辑/联动，用后端代码挖掘出的联动关系（LINK）作为用例来源补充。两者都必须进计划的 Coverage Matrix，不得以「PRD 未写」为由跳过 LINK 条目。Phase 0 联动挖掘产出 `<test_dir>/<模块>/linkage.map.md` 落盘资产。

## 项目配置（每次必读）

所有路径与登录值来自 `.claude/playwright-test.config.yaml`——**先找会话 cwd 下的**（0.2.6 起子目录布局在 e2e_root/.claude/，Claude Code 从 e2e_root 启动时 cwd 即是），没有再找 git 根 `.claude/`（根布局，或 0.2.5 及以前的子目录布局）。下文「项目根」一律指 config 所在目录：
`project.e2e_root`（E2E 子项目根，默认 `.`）、`project.pkg_manager`、`frontend.test_dir`（E2E 根，相对 e2e_root，默认 `tests/e2e`）、`frontend.views_root`、`frontend.vue_dirs`、`frontend.fixtures_auth`、
`login.*`、`backend.api_prefix`、`health_check.{url,slow_threshold_ms}`。
**两处都没有 → 先执行 `/wl-e2e:init`（项目初始化），不要凭猜测继续。**

**路径基准（两条，务必分清）**：`test_dir` / `fixtures_auth` / `login.storage_state` / `.env.e2e.local` **相对 e2e_root**；`vue_dirs` / `backend.repo_path` 相对 `frontend.root`；`views_root` 相对项目根（= config 所在目录）。在项目根用 Read / Write / Glob 操作 E2E 内部路径时拼 `<e2e_root>/` 前缀（为 `.` 时省略；`test_dir` 为 `.` 时也省略）。下文 `<test_dir>/...` 在 e2e_root 内执行时按原样写，在项目根操作文件时加前缀。**0.2.6 子目录布局下 config 与 `.mcp.json` 都在 e2e_root、`e2e_root` 为 `.`，会话 cwd = 项目根 = e2e_root，三者重合，前缀与 `cd` 全部省略**；只有 0.2.5 及以前的子目录布局（config 在 git 根、`e2e_root` 非 `.`）才需要区分 cwd 并拼 `../`——Claude Code 从 e2e_root 启动（MCP 要求，见 Pre-flight 第 8 条），项目根路径（config、`<views_root>`、`<frontend.root>`）按 e2e_root 到 git 根的层级拼 `../`。

**执行前缀 `<PKG>`（按 `project.pkg_manager` 展开）**：npm → `npm exec --`（**必须带 `--`**，否则 `--list` / `--reporter` 被 npm 吞掉变成无参真跑）；pnpm → `pnpm exec`；yarn → `yarn`；bun → `bunx`。
**所有 playwright 命令以 e2e_root 为 cwd**（Playwright 只在 cwd 找 config，npm 只从 cwd 找依赖）：`cd <e2e_root> && <PKG> playwright test <test_dir>/<模块> --reporter=list`。不在 e2e_root 下跑会回退到全局 playwright 或 npx 下载，报 `two different versions of @playwright/test` 之类错误。

配置里 `${ENV_NAME}` 引用的敏感值从 **e2e_root 下**的 `.env.e2e.local` 解析后使用，不写进任何落盘 spec。

## 模式选择（**强制首步，必做**）

技能被调用后，**必须先用 AskUserQuestion 让用户选择模式**，再继续任何后续步骤。三种模式互斥，选项标签即用户看到的菜单：

| 模式 | 含义 | 后续路径 |
|------|------|---------|
| **跑现有测试（不修）** | 运行 `<test_dir>/` 下已存在的 spec，收集通过/失败结果，**不**进入修复阶段。适合回归验证 / 改动后冒烟 | Pre-flight → 选模块 → `cd <e2e_root> && <PKG> playwright test` → 汇总报告 |
| **跑现有 + Heal** | 跑现有测试；若失败走 Phase 3 Healer 修复并三轮验证 | Pre-flight → 选模块 → 跑测试 → 若失败走 Phase 3 |
| **生成新测试** | Plan → Generate，可能含 Heal。新模块/新功能场景 | 用户指定模块 → Phase 0 → Phase 1 → Phase 2 → Phase 3 |

**AskUserQuestion 模板**（模式题直接复用；**模块题的选项必须先扫描生成**——`LS`/`Glob` 列出 `<test_dir>/` 下子目录，排除基建目录（fixtures、auth、specs、.auth、node_modules 等），把业务模块目录作为 options；目录很多时列前 3-4 个 + 「全量」）：

```json
{
  "questions": [
    {
      "question": "你想用哪种模式？",
      "header": "执行模式",
      "options": [
        {"label": "跑现有测试（不修）", "description": "运行 <test_dir>/ 下已存在的 spec，收集通过/失败结果，不进入修复阶段"},
        {"label": "跑现有 + Heal", "description": "跑现有测试，若失败进入 Phase 3 Healer 修复并三轮验证"},
        {"label": "生成新测试", "description": "走 Plan → Generate，可能含 Heal（需先指定目标模块）"}
      ],
      "multiSelect": false
    },
    {
      "question": "目标模块（跑模式只支持 <test_dir>/ 下已存在的目录）",
      "header": "目标模块",
      "options": [
        {"label": "<模块A目录名>（已存在）", "description": "<test_dir>/<模块A>/，<一句话说明>"},
        {"label": "<模块B目录名>（已存在）", "description": "<test_dir>/<模块B>/，<一句话说明>"},
        {"label": "全量 <test_dir>/", "description": "<test_dir>/** 下所有 spec（含 auth、fixtures、smoke）"}
      ],
      "multiSelect": false
    }
  ]
}
```

**未明确时的兜底** — 若用户直接说"跑一下"或"测试"而无具体指向：默认走 **跑现有 + Heal**，目标取 `<test_dir>/` 下扫描到的第一个业务模块（多个时用上面的模块题让用户选）。生成新测试永远需要显式模块。

输入（仅生成新模式）：目标模块（如 `销售合同` / `<views_root>/contract/sale`）。未提供时先从 `<views_root>/` 推断候选并与用户确认。产出目录命名 `<test_dir>/<views域名>-<子模块>/`（如 `contract/sale` → `tests/e2e/contract-sale/`）。

## Pre-flight（每次必做）

1. **执行目录与依赖（先于一切命令）**：读 `project.e2e_root`，确认 `<e2e_root>/package.json` 含 `@playwright/test`、`@types/node`、`typescript`（后两者是 tsc 校验必需，缺了必报 `Cannot find name 'process'`），`<e2e_root>/playwright.config.ts` 存在、`node -v` ≥ 18。任一缺失 → 先补（缺依赖 → `cd <e2e_root> && npm install`；缺 `@types/node` / `typescript` → `cd <e2e_root> && npm i -D @types/node@20 typescript`；缺 config → 跑 `/wl-e2e:init`；Node <18 → `cd <e2e_root> && nvm use`（有 `.nvmrc`）或 `export PATH="$HOME/.nvm/versions/node/vX/bin:$PATH"`——**不要在 <18 下硬跑**，只报 `firstError ??=` 语法错误，且 `pree2e` 守卫不覆盖 `npm exec`）。此后所有 playwright 命令一律 `cd <e2e_root> && <PKG> playwright ...`，**不要在项目根直接跑**。

2. **浏览器复用检查（防重复下载，先于一切测试命令）**：禁止直接跑 `playwright install`。先按下面顺序判断——pinned revision 已在本地就直接用；缺失但本地有其他 chromium 就通过 `E2E_CHROMIUM_EXECUTABLE` 复用；本地一个都没有才允许下载（首次）：

   ```bash
   cd <e2e_root>
   PW_DIR="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/Library/Caches/ms-playwright}"
   [ -d "$PW_DIR" ] || PW_DIR="$HOME/.cache/ms-playwright"   # Linux 回退
   NEED_REV=$(${PKG} playwright install chromium --dry-run 2>/dev/null | grep -oE 'playwright chromium v[0-9]+' | grep -oE '[0-9]+' | head -1)
   if [ -f "$PW_DIR/chromium-$NEED_REV/INSTALLATION_COMPLETE" ]; then
     echo "OK: pinned chromium-$NEED_REV 已在本地，直接运行"
   else
     BEST=$(ls -d "$PW_DIR"/chromium-* 2>/dev/null | grep -oE '[0-9]+$' | sort -n | tail -1)
     if [ -n "$BEST" ]; then
       export E2E_CHROMIUM_EXECUTABLE=$(find "$PW_DIR/chromium-$BEST" -maxdepth 5 -path "*.app/Contents/MacOS/*" -type f 2>/dev/null | head -1)
       echo "复用本地 chromium-$BEST（export E2E_CHROMIUM_EXECUTABLE=$E2E_CHROMIUM_EXECUTABLE）"
     else
       ${PKG} playwright install chromium   # 仅本地无任何 chromium 时
     fi
   fi
   ```

   其中 `${PKG}` 按 `project.pkg_manager` 展开（见上文「执行前缀」表：npm → `npm exec --`、pnpm → `pnpm exec`、yarn → `yarn`、bun → `bunx`）。**无头模式注意**：Playwright 无头默认用 `chromium_headless_shell-<rev>`，本地常只有完整 `chromium-<rev>`；`references/playwright-config-template.ts` 生成的 config 已在无头且未指定 `E2E_CHROMIUM_EXECUTABLE` 时设 `channel: 'chromium'` 走完整版新无头模式，**不要为此下载 headless shell**。**复用兜底**：若复用启动报协议错误（`Playwright stopped responding` / CDP mismatch，说明本地构建与 Playwright 版本差距过大）→ 此时才 `playwright install chromium` 下载，去掉 env 变量重试。Linux 无 `.app` 布局时，`find` 改查 `-name chrome -o -name headless_shell`。**env 变量是会话级 export**，后续所有测试命令都会继承，无需每条重设。

3. **令牌新鲜度**：`<e2e_root>/<login.storage_state>` 指向的 storage state 文件距上次生成超过 ~30 分钟 → 先删掉它，重跑登录 spec（auth fixture 会重新落盘；登录实现见 `frontend.fixtures_auth`）。refresh-token 有轮换：任何一次刷新后旧文件即失效。**刷新必须在派发代理之前由主会话做**：代理在 MCP 浏览器里用 `browser_set_storage_state` 加载这个文件（只传路径），**任何代理都不得用 `browser_type` 输账号密码**——密码会进工具调用参数 / transcript。
4. 确认 `<e2e_root>/playwright.config.ts`：chromium、`headless: false`（用户要看浏览器）、storageState 自动注入、`launchOptions.executablePath` 读取 `E2E_CHROMIUM_EXECUTABLE`（缺失此项时复用不生效，先补上）。
5. 定位模块：读 `<views_root>/<域>/` 的 index.vue 与共享组件，记下路由 URL（hash 模式，`#/xxx`；history 模式按项目 config 的 traps_extra）和菜单路径。
6. **联动资产新鲜度**（仅生成新模式）：`<e2e_root>/<test_dir>/<模块>/linkage.map.md` 若已存在，检查其头部「模块信息」里的后端 Service 文件与 PRD 版本是否仍是当前版本（后端大改/PRD 换版 → 重跑 Phase 0 增量更新；未变 → 直接复用，跳过 Phase 0）。
7. **环境健康**（跑测试模式）：测试环境慢窗口（API 单请求超过 `health_check.slow_threshold_ms` / 页面卡加载）会让全量连环超时——先 curl 探 `health_check.url` 延迟，异常时告知用户择时重跑或加 `--retries=2`，不要盲目归因为用例缺陷。
8. **playwright-test MCP 可用性**（生成新模式与 Heal 模式必做；「跑现有不修」可跳过）：planner / generator / healer 的 `tools:` 全部依赖 `mcp__playwright-test__*`（Playwright 自带 test-runner MCP，插件不内置）。**本插件 MCP 一律项目级、`.mcp.json` 跟 e2e_root 走**：init 在 `<e2e_root>/.mcp.json` 生成注册，两种布局内容一致（`node node_modules/@playwright/test/cli.js run-test-mcp-server --config playwright.config.ts`，args 相对 e2e_root，随仓库入库，同事 clone 即可用）。**Claude Code 启动 MCP 子进程的 cwd = 会话启动目录**，`.mcp.json` 的相对路径按它解析——所以子目录布局下 **Claude Code 必须从 e2e_root 启动**（`cd e2e && claude`）：0.2.4 及之前文件放 git 根、args 写 `e2e/...`，从 `e2e/` 启动时 Claude Code 会向上读到它却以 `e2e/` 为 cwd，拼成 `e2e/e2e/node_modules/...` → `MODULE_NOT_FOUND` → `CONNECTION_CLOSED`（实测从 `e2e/` 启动 0/3 成功、从根启动 6/6 成功），用户「反复重进」只是碰巧换了目录；根布局下两者相同。**不要用 user 级 `npx playwright run-test-mcp-server`**：它跟全局 playwright 版本走、从 git 根启动时 cwd 下没有 config——子目录布局下没有 config，`browser_*` 必须先 `*_setup_page`（依赖 config），实测 `browser_navigate` 直接报 `Must setup test`，`test_list` / `test_run` 还会扫到整仓其它 `*.spec.ts` 并因全局 / 本地两份 `@playwright/test` 报 `did not expect test.use()`（0 tests，`--config` 也救不了），整条浏览器链路不可用；根布局下虽能跑，版本也与项目锁的不一致。检查顺序：⓪ 子目录布局下 `pwd` 必须是 `<e2e_root>`——不是 → **停止**，提示用户从 e2e_root 重启 Claude Code（在原目录重进多少次都一样；退出前先让在跑的子代理落盘）；① `<e2e_root>/.mcp.json` 有 `mcpServers.playwright-test` 且 args 为本地 cli + `--config`（路径相对 e2e_root），没有 → 重跑 `/wl-e2e:init`；② 当前会话工具列表有 `mcp__playwright-test__browser_navigate`，没有 → **提示用户从 e2e_root 启动 Claude Code 并批准项目 MCP 后再跑**（不是单纯「重启」：启动目录不对重启无效）；③ 本机若有同名 user 级注册（`~/.claude.json` 的 `mcpServers.playwright-test`）→ 建议删除 `claude mcp remove playwright-test -s user`，不要留两份。任一不满足都**停止，不要降级成纯看代码生成**——没有真浏览器验证，反绿化五禁令形同虚设。可用性以在 e2e_root 下 `test_list` 能列出测试为准，不看 `claude mcp list` 的 Connected。连接失败先看日志 `~/Library/Caches/claude-cli-nodejs/<会话目录 slug>/mcp-logs-playwright-test/*.jsonl`（Claude Code 按启动目录分目录存，错误原文在里面）。

## Phase 0 — Linkage Miner（playwright-linkage-miner 代理，仅生成新模式且资产缺失/过期时）

产出 `<test_dir>/<模块>/linkage.map.md`（落盘资产，Planner/Generator 的输入）：第 1 节 REQ 清单（PRD 提取）+ 第 2 节 LINK 联动矩阵（后端 Service 挖掘：正向回写/反向扣回/反向拦截/MQ 同步，每条带 `文件:行号` 证据与置信度；**验证方式含双列——API 与 DB（`表.字段 → 期望变化`，状态列标枚举常量名而非数字码，回写列从对方 ServiceImpl 反查）**，双验证规则起生效）+ 第 3 节运行时探索记录 + 第 4 节待人工确认项。只读代码不跑浏览器；形态与分组见 miner 代理内说明（项目内若已有已验证的 linkage.map.md，参照其表格列与写法）。

**停滞回退**：子代理停滞两次 → 主会话直接挖掘（Grep 后端 Service 的跨模块调用 + PRD 逐条提炼），产物格式不变。

## 跑现有测试（模式：「跑现有（不修）」/「跑现有 + Heal」）

**目标模块校验**：路径必须落在 `<test_dir>/<已存在模块>/`；若用户给的是 `<views_root>/...` 源码路径，先映射到对应 `<test_dir>/<视图域>-<子模块>/`。找不到对应目录 → 用 AskUserQuestion 列出 `<test_dir>/` 下已存在的子目录让用户选。

### 步骤 1：实跑全量

```bash
# 跑现有测试（有头，用户可观览）。所有命令在 e2e_root 下执行；npm 必须带 --
cd <e2e_root> && <PKG> playwright test <test_dir>/<模块> --reporter=line
# 全量
cd <e2e_root> && <PKG> playwright test --reporter=line
```

收集失败现场（模板 config 把每个模块目录变成一个 project，产物按模块落盘；老布局单目录也兼容）：
`find <e2e_root>/<test_dir> -path '*/test-results/*' -name error-context.md`——含失败用例的现场快照与控制台日志。
reporter 里的 `[项目名]` 是模块目录名（老布局根级 spec 为 `[root]`），**不是** `[chromium]`。Playwright 每次运行开始会清空各 project 的 `test-results/`（包括本次没跑的模块），产物是瞬时的。

### 步骤 2：模式分支

- **跑现有（不修）**：汇总 pass/fail 列表 + 各用例耗时，**直接结束**。不进入 Phase 3。
- **跑现有 + Heal**：若全部通过 → 汇报"三轮绿"并结束；若有失败 → 进入 **Phase 3 — Healer**（不跳 Planner/Generator）。

### 报告模板

```
== 跑测试报告 ==
模块: <e2e_root>/<test_dir>/<模块>
命令: cd <e2e_root> && <PKG> playwright test ... --reporter=line
通过: X / Y
失败: Z（list: 用例名 → 失败原因摘要）
磁盘现场: <e2e_root>/<test_dir>/<模块>/test-results/<失败用例>-*/error-context.md
下一步: 进入 Phase 3 Healer（仅跑+heal 时）
```

## Phase 1 — Planner（playwright-test-planner 代理）

提示词必备要素：**以源码为准**（列表/表单/详情组件 + API 目录）、浏览器只做轻量验证（**严禁打开重型新增抽屉**，曾致连续三次流式停滞）、seed 优先用现成的 `<test_dir>/seed.spec.ts`（存在时）、计划存 `<test_dir>/<模块>/test.plan.md`（含用例→spec 文件映射、依赖顺序、API 断言、Difficulty）。**输入含 Phase 0 联动资产**：每条用例带 `Covers: REQ-xx/LINK-xx`，计划末尾出 **Coverage Matrix**（REQ/LINK → 承接用例 双向可追溯；仅联动图自身标 E2E-N/A 的条目可标 N/A；项目内已有已验证 plan 时参照其 §Coverage Matrix）。跨模块联动用例单独成 suite（形态 C，见 Generator 节）。

**计划三轮检查**：
1. **覆盖度**：源码里的按钮/操作/API 是否都有用例，有无臆造功能；**Coverage Matrix 无遗漏行**（每条 REQ/LINK 都有承接用例或 N/A 标注）
2. **定位器真实性**：计划引用的 placeholder/label 是否已在组件源码 grep 核实
3. **依赖与顺序**：数据依赖（谁创建、谁消费、谁清理）、执行顺序（workers=1 按文件名字母序）、API 端点拼写

**停滞回退**：Planner 停滞两次 → 主会话直接按源码产出计划（grep 组件结构 + API 文件，浏览器只轻量验证路由），不再依赖子代理；**主会话接管同样必须产出并双向同步 `test.cases.md`，不得因回退省略**。

**用例清单表（默认产出，强制）**：生成计划的同时，必须在同一目录产出 `<test_dir>/<模块>/test.cases.md`（与 `test.plan.md` 同目录），作为「一表看全」的对照审核依据。三线表，每行一条用例，采用「精简执行单」模板，列固定为：`用例编号 | 用例名称 | 前置条件 | 测试步骤 | 预期结果 | 执行状态`（前置条件取 Data dependencies；测试步骤/预期结果取该用例编号步骤的 Action / Expected·Assert，多步用 `<br>` 连接）；表后附汇总（总数 / 通过 / 未通过 / 未生成）。状态取值 `⬜ 未生成`（计划阶段默认）/ `🟡 已生成（待执行）`（Generator 落盘后）/ `✅ 通过` / `⚠️ 未通过（原因）`（跑测 / Healer 后回写）。
**双向同步（强制）**：`test.cases.md` 与 `test.plan.md` 逐条一一对应、双向同步——计划增删用例或改标题/Covers/Difficulty，清单表同步；清单表修正亦回写计划；Phase 2 生成 spec、Phase 3 修复复跑导致状态变化时，必须回写清单表状态列。二者不一致视为交付未完成。

## Phase 2 — Generator（playwright-test-generator 代理）

按 suite 串行派发；要求**每完成一个用例立即 generator_write_test 落盘**；项目内已有 spec 助手（如 `itemSelect`/`cellByTitle`/`clickWhenSettled`/`openOwnOptions` 类函数）优先直接复制改造，没有则按 generator 代理内的模板新建；spec 不含登录步骤（storageState 已配）。**联动 suite（形态 C：API 铺因 → UI 触发 → 双验证复查 API OR DB，任一通过即过）**生成规则见 `playwright-test-generator.md` 的 Cross-module Linkage Cases 节；`assertEither` OR 模板、`readTenantId` 解包、DB before 快照 `.catch` 退化等参考实现见插件 `references/linkage-assert-either.md`（项目内若已有跑绿的联动 spec 与 `_db.ts`/`_helpers.ts`，优先参照项目内的）。DB 分支独立可用性用 `E2E_SIMULATE_API_FAIL=1` 实证。

**代码三轮检查**：
1. `cd <e2e_root> && npx tsc --noEmit --skipLibCheck --target es2022 --module esnext --moduleResolution bundler --lib es2022,dom <test_dir>/<模块>/*.spec.ts`（在 e2e_root 下才能解析到 `@playwright/test` 类型；devDependencies 需含 `@types/node` + `typescript`——init 已生成，老工程 `npm i -D @types/node@20 typescript@^5`，否则 `Cannot find name 'process'` 满屏）
2. 对照计划逐条核对步骤与 API（特别：`update` 要排除 `update-status`；waitForResponse 必须在动作**前**注册）
3. UI 库/表格库陷阱复查 → 逐条对照本 skill 目录 `known-traps.md` + 配置里的 `traps_extra`

**停滞回退**：子代理停滞（600s 看护）→ 恢复一次（"从断点继续"）→ 再停滞 → 放弃子代理，主会话直接写 spec（已验证可行且更稳）。

## Phase 3 — Healer（playwright-test-healer 代理）

**触发条件**：
- 「生成新测试」模式：Phase 2 Generator 写完 spec 后**自动跑全量**收集失败 → 进入 Healer 修复
- 「跑现有 + Heal」模式：跑现有测试发现失败 → 直接进入 Healer（**不**跳 Planner/Generator）
- 「跑现有（不修）」模式：**永不触发**

先实跑全量收集失败（`--reporter=line`），把失败清单 + `<e2e_root>/<test_dir>/<模块>/test-results/*/error-context.md` 磁盘路径交给 healer，并写入防停滞纪律与已知陷阱表。要求：只修定位器/等待/文案，**不得弱化断言**；修一个用例立刻单跑验证（`-g "用例名"`）。

**三轮验证**：修复后全量绿 → 再全量绿一次 → 主会话独立复跑一次绿。偶发抖动（如 hover 未展开）不许靠重跑糊弄，加重试机制根治。

## 防停滞纪律（所有阶段强制）

- **停滞处置（适用于任一阶段的任何子代理）**：停滞（600s 看护）→ 恢复一次（"从断点继续"）→ 再停滞 → **放弃该子代理，主会话接管该阶段**（Planner→主会话直接产出计划；Generator→主会话直接写 spec；Healer→主会话自己修复），不要继续恢复第三次
- **严禁**对打开的表单抽屉做整页 snapshot；定位只用限定 target 的小范围快照
- 信息源优先级：磁盘 `error-context.md` > 源码 grep > 小范围快照
- 每步之间文字输出 1-2 句以内，快速推进
- MCP 浏览器可能崩溃（"Test has already stopped"）→ 改用真实 runner + 磁盘现场完成诊断

## Common Mistakes

| 错误 | 后果 |
|------|------|
| **不检查本地直接 `playwright install`** | 本地已有可用 chromium（其他 revision）仍白下载几百 MB；必须先走 Pre-flight 第 2 条三段判断；无头缺 headless shell 时用 `channel: 'chromium'` 复用完整版 |
| **在项目根直接跑 playwright（依赖在 e2e_root 子目录）** | 回退到全局 playwright 或触发 npx 下载，报 `two different versions of @playwright/test` / 找不到 config；一律 `cd <e2e_root> && <PKG> playwright ...` |
| **`npm exec playwright test --list` 不带 `--`** | `--list` / `--reporter` 被 npm 自己吞掉，变成无参真跑（开浏览器跑全部用例）；npm 的前缀必须是 `npm exec --` |
| **`npm run x --silent && y` 做 Node 版本守卫** | npm 6 的 `--silent` 连子脚本的错误信息一起吞掉，只看到 ELIFECYCLE；用 npm 原生 `pree2e` 钩子，失败即中止主脚本 |
| **在 Node <18 下直接跑 `npm exec -- playwright` / `npx`** | 只报 `firstError ??=` 语法错误；`pree2e` 守卫不覆盖 `npm exec`，先 `cd <e2e_root> && nvm use`（有 `.nvmrc`）再跑 |
| **用 user 级 `npx playwright run-test-mcp-server` 而不是 `<e2e_root>/.mcp.json`**（任何布局） | user 级跟全局 playwright 版本走、cwd 下没有 config：子目录布局下整条浏览器链路不可用（`Must setup test` / 0 tests + 一屏 vitest），根布局下版本与项目锁的不一致；统一用 init 生成的 `<e2e_root>/.mcp.json`（e2e 本地 cli + `--config`，路径相对 e2e_root），可用性以 e2e_root 下 `test_list` 为准 |
| **子目录布局下 Claude Code 从 git 根启动，或 `.mcp.json` 留在 git 根、args 带子目录前缀** | MCP 子进程 cwd = 会话启动目录：从 `e2e/` 启动时 git 根的 `.mcp.json` 被按 `e2e/` 解析成 `e2e/e2e/...` → `MODULE_NOT_FOUND` → `CONNECTION_CLOSED`，用户「反复重进」只是碰巧换了目录（实测 0/3 vs 6/6）。规则：`.mcp.json` 在 e2e_root、路径相对 e2e_root、Claude Code 从 e2e_root 启动；已在错误目录启动的会话 `/mcp` 重连也救不回，等子代理落盘后从 e2e_root 重进 |
| **e2e 工程没装 `@types/node` / `typescript` 就跑 tsc 校验** | `Cannot find name 'process'` / `Cannot find module 'node:fs'` 满屏，`npx tsc` 还会去下载；`npm i -D @types/node@20 typescript@^5`（init 已生成） |
| **代理用 `browser_type` 在 MCP 浏览器里输密码登录** | 密码进工具调用参数 / transcript；登录态由主会话跑 auth spec 刷新（Pre-flight 第 3 条），代理只用 `browser_set_storage_state` 传**路径**加载，缺失 / 过期就停下让主会话刷新 |
| 四个 suite 并行派发生成代理 | 共用单浏览器会话，互相打架 |
| 生成后直接交付不跑 tsc | `await` 层级错误这类低级 bug 混进去 |
| 计划里写臆造的 placeholder | 首轮大面积失败 |
| 只跑一轮全量就宣布完成 | 偶发抖动被掩盖 |
| **跳过模式选择直接开干** | 用户要的是「跑现有」结果跑了 Planner 浪费数分钟；或用户要 Heal 结果跳过了修复 |
| **「跑现有（不修）」模式偷偷进 Phase 3** | 用户明确说不修，结果被自动修复，越权 |
| **「跑现有 + Heal」全绿后没复跑两次就交付** | 与生成模式相同：三轮验证不可省 |
| **跳过 Phase 0 直接 Planner**（生成模式且 linkage.map.md 缺失、backend 可用时） | 跨模块联动永远测不到，Coverage Matrix 无 LINK 行可追溯 |
| **以「PRD 未写」为由跳过 LINK 条目** | 违反用户固化优先级规则：REQ 优先、LINK 必须补充进 Coverage Matrix |
| **环境慢窗口把连环超时当用例缺陷修** | 先探环境延迟（Pre-flight 第 7 条），环境级失败（全部超时、无断言/定位错误）择时重跑或 `--retries=2`，别乱改用例 |
| **DB 断言漏 tenant_id/deleted 过滤或手写 SQL 绕开 queryRow 类助手** | 串租户数据误判——queryRow 已强制注入 `tenant_id = ? AND deleted = 0`，禁止绕开 |
| **双验证写成 AND 语义（两个都过才过）/ DB 状态列按数字码断言** | 规则是 API OR DB **任一通过即过**（AND 会重新引入权限依赖）；DB 状态列实存枚举名（如 `'PARTIAL_WRITE_OFF'`）不是数字码 |

**Red Flags**：跳过 Pre-flight 直接开跑 / 跳过模式选择直接进 Planner / 配置文件缺失仍凭猜测继续 / 子代理停滞两次仍在恢复 / 宣布完成时拿不出三轮绿色运行记录 —— 停下来回到对应阶段。

## 陷阱速查

组件库/表格库/令牌等已验证陷阱与修法见本目录 `known-traps.md`（通用层陷阱 +芋道系业务示例；写生成提示词时直接粘给代理）。项目专属陷阱写在配置的 `traps_extra`，一并粘给代理。
