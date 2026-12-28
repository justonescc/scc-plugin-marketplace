---
name: e2e-test-pipeline
description: Use when the user asks to run existing Playwright E2E tests, create a Playwright E2E test plan, generate E2E test files, or heal failing E2E tests for a web module (e.g. a business CRUD module under src/views), or asks for the complete E2E pipeline 测试计划+生成测试+修复 with fixed three-round PRD/code exploration in planning (计划固定三轮) and configurable full-run rounds after generation/fix via E2E_RUN_ROUNDS (default 1). Requires project config .claude/playwright-test.config.yaml in the working directory (run /wl-e2e:init first if missing).
---

# E2E Test Pipeline（Linkage Miner → Planner → Generator → Healer）

## Overview

四个专家子代理**严格串行**执行（共用一个有头 chromium 会话，绝不能并行）；**探索 PRD + 代码、生成计划的阶段固定做三轮检查**，**代码生成与修复阶段的全量运行验证轮次由配置 `E2E_RUN_ROUNDS` 决定（默认 1）**。核心教训（实测来源：2026-09 采购类合同模块全流程首批试点）：子代理流在浏览器重页面上会停滞，下述防停滞纪律是强制的，不是建议。

**轮次口径（2026-12-28 用户裁决）**：**计划三轮** = 固定 3 轮、不可配，探索 PRD + 源码的迭代检查（第 1 轮五类覆盖度、第 2 轮定位器与断言真实性、第 3 轮依赖顺序与收口）；**代码检查** = 单次三项静态检查（tsc/API 核对/陷阱），不重复三轮；**执行验证轮次** = 读 `<e2e_root>/.env.e2e.local` 的 `E2E_RUN_ROUNDS`（与 `E2E_HEADLESS` 同处「可选：环境覆盖」段；留空或 1 = 跑一次全量绿即交付，设 3 = 连续三轮全量绿）。

**关联需求覆盖（用户已固化的优先级规则）**：PRD 里的逻辑/联动（REQ）优先做成用例；PRD 未覆盖的逻辑/联动，用后端代码挖掘出的联动关系（LINK）作为用例来源补充。两者都必须进计划的 Coverage Matrix，不得以「PRD 未写」为由跳过 LINK 条目。Phase 0 联动挖掘产出 `<test_dir>/<模块>/docs/linkage.map.md` 落盘资产。

## 项目配置（每次必读）

所有路径与登录值来自 `.claude/playwright-test.config.yaml`——**先找会话 cwd 下的**（0.2.6 起子目录布局在 e2e_root/.claude/，Claude Code 从 e2e_root 启动时 cwd 即是），没有再找 git 根 `.claude/`（根布局，或 0.2.5 及以前的子目录布局）。下文「项目根」一律指 config 所在目录：
`project.e2e_root`（E2E 子项目根，默认 `.`）、`project.pkg_manager`、`frontend.test_dir`（E2E 根，相对 e2e_root，默认 `tests/e2e`）、`frontend.views_root`、`frontend.vue_dirs`、`frontend.fixtures_auth`、`frontend.fixtures_session`（1.0.0：业务 spec 从它导入 test）、
`login.*`（含 `accounts[]` 多角色清单——**运行期由 `fixtures/roles.ts` 读取**，为空 = 单角色 `DEFAULT`；改角色只需重跑 auth spec，不用重跑 init；**1.1.0 凭据按库分套**：`login.tenant / username / password / storage_state` 与 `accounts[].*` 的值可含 `<DB>`，roles.ts 按 `E2E_DB_DATABASE`（留空 = `db_verify.default`）替换——`${…}` 内大写拼 env 变量名 `E2E_TEST_*` / `E2E_PREPROD_*`，路径小写拼 `.auth/test/` / `.auth/preprod/`；切库 = 账号 + 登录态 + DB 一起切，切完先重跑 auth spec）、`project.multi_tenant`（init B14 探测：多租户 → DB 断言必须传 tenantId；单租户 → `login.fields.tenant` / `login.tenant` 留空）、`backend.api_prefix`、`health_check.{url,slow_threshold_ms}`、`db_verify.*`（1.0.0 默认开启）。**★ Web 地址唯一来源是 `.env.e2e.local` 的 `E2E_BASE_URL` / `E2E_LOGIN_URL`**：config 的 `login.url` / `health_check.url` 只是 `${E2E_*}` 文档引用，fixture / playwright.config 不读；fixture 对地址不设硬编码兜底、缺失即报错。init 的 B12 扫描值可能不准（如把 OSS 桶直连当 Web 入口，桶对 index.html 设 `Content-Disposition: attachment` 触发 `Download is starting`），冒烟前必须核对 env 里的值是不是浏览器实际访问的地址。
**两处都没有 → 先执行 `/wl-e2e:init`（项目初始化），不要凭猜测继续。**

**路径基准（两条，务必分清）**：`test_dir` / `fixtures_auth` / `login.storage_state` / `.env.e2e.local` **相对 e2e_root**；`vue_dirs` / `backend.repo_path` 相对 `frontend.root`；`views_root` 相对项目根（= config 所在目录）。在项目根用 Read / Write / Glob 操作 E2E 内部路径时拼 `<e2e_root>/` 前缀（为 `.` 时省略；`test_dir` 为 `.` 时也省略）。下文 `<test_dir>/...` 在 e2e_root 内执行时按原样写，在项目根操作文件时加前缀。**0.2.6 子目录布局下 config 与 `.mcp.json` 都在 e2e_root、`e2e_root` 为 `.`，会话 cwd = 项目根 = e2e_root，三者重合，前缀与 `cd` 全部省略**；只有 0.2.5 及以前的子目录布局（config 在 git 根、`e2e_root` 非 `.`）才需要区分 cwd 并拼 `../`——Claude Code 从 e2e_root 启动（MCP 要求，见 Pre-flight 第 8 条），项目根路径（config、`<views_root>`、`<frontend.root>`）按 e2e_root 到 git 根的层级拼 `../`。

**模块目录布局（1.2.0 固定约定）**：`<test_dir>/<模块>/` 自包含一个模块的全部资产与记录，四层各司其职——

```
<test_dir>/<模块>/
├── docs/          测试模式造出的设计资产：linkage.map.md / test.plan.md / test.cases.md / test.cases.yunxiao.xlsx
├── reports/       两模式跑出的执行记录：<yyyyMMdd-HHmm>-<test|regress>.md，每次新建不覆盖
├── *.spec.ts      代码留在模块根（含 _helpers.ts）
└── test-results/  Playwright 瞬时产物（每次运行清空，已 gitignore）
```

spec **不挪进子目录**：`playwright.config.ts` 的 `moduleProjects()` 只扫 `<test_dir>` 一级目录、`hasSpec` 递归判断，模块内加 `docs/` / `reports/` 不会变成新 project；`playwright test <模块>` 按路径过滤、tsc 的 `<模块>/*.spec.ts`、`outputDir` 都只认模块根。两模式共用同一批 spec——测试模式「造资产」（docs + spec）、回归模式「跑资产」（只出 reports），分的是 docs 与 reports，**不是**把 spec 按模式复制两份。`docs/` / `reports/` 不存在就先建。扫描到模块里文档仍平铺在根（1.2.0 之前的旧布局）→ 按「扫描即询问」回问用户是否迁移（`mv` 四个文档进 `docs/`、`test.report.md` 改名进 `reports/`），**不要**回退到旧路径写入。

**执行前缀 `<PKG>`（按 `project.pkg_manager` 展开）**：npm → `npm exec --`（**必须带 `--`**，否则 `--list` / `--reporter` 被 npm 吞掉变成无参真跑）；pnpm → `pnpm exec`；yarn → `yarn`；bun → `bunx`。
**所有 playwright 命令以 e2e_root 为 cwd**（Playwright 只在 cwd 找 config，npm 只从 cwd 找依赖）：`cd <e2e_root> && <PKG> playwright test <test_dir>/<模块> --reporter=list`。不在 e2e_root 下跑会回退到全局 playwright 或 npx 下载，报 `two different versions of @playwright/test` 之类错误。

**执行范围纪律（多 project 目录强制）**：`playwright.config.ts` 的 `moduleProjects()` 把 `<test_dir>/` 下每个含 spec 的业务目录变成一个 project，因此在 e2e_root **裸跑 `playwright test`（不带范围）会牵连所有模块**。每次执行必须显式限定：`cd <e2e_root> && <PKG> playwright test --project=<模块> --reporter=line`（或指定模块路径 / `-g "<用例编号前缀>"` 精确限定）；只处理某模块时绝不跑全量。刷新登录态可单独跑 `auth` 项目（`playwright test --project=auth`）。用户未指定范围且存在多个模块时按「模式选择」的模块题询问，不得自行全量开跑。

配置里 `${ENV_NAME}` 引用的敏感值从 **e2e_root 下**的 `.env.e2e.local` 解析后使用，不写进任何落盘 spec。

**文档职责划分（用户裁决 2026-12-22）**：`docs/test.plan.md` 只写测试计划相关内容（轮次记录、角色与账号映射、用例→spec 映射、关键定位器、API 断言端点、Difficulty、Coverage Matrix）；执行期差异台账、执行期降级记录、失败归因、执行轮次汇总、复盘与提缺陷决策一律写进每次执行产出的 `<test_dir>/<模块>/reports/<yyyyMMdd-HHmm>-<test|regress>.md`（每次新建、不覆盖），不得写进 plan。

## 全局强制原则 R1–R7（插件级硬红线，所有项目 / 所有代理一律遵循）

> 以下原则**固化在插件中**，不依赖项目 `.claude/playwright-test.config.yaml` 是否配置 `rules_extra`：`/wl-e2e:init` 初始化的任何新项目、任何使用本流水线的项目与协作者均必须遵守。项目 config 的 `rules_extra` 只允许**补充或加严**，不得豁免、弱化或改写本节；主会话与 Linkage Miner / Planner / Generator / Healer 四个子代理每次执行均受其约束。违反任一条即属 Red Flag，必须停下回到对应阶段，不得带病交付。

- **R1 — 用例清单与 Excel 同步产出**：Phase 1 生成 `test.plan.md` 时必须同步产出同目录 `test.cases.md` 与唯一 Excel 交付物 `test.cases.yunxiao.xlsx`（云效模板，见下文「Excel 交付」与「云效用例表格模板」，不引用外部样例文件；旧 `test.cases.xlsx` 已废弃）。用例增删或执行状态回写后必须同步重生成 xlsx。
- **R2 — 扫描即询问**：凡扫描到差异、缺口或冲突（PRD 纳入范围、凭据格式/角色命名、`login.accounts[]` 为空、未覆盖的 PRD、环境/DB 不可用等），必须先用 `AskUserQuestion` 回问用户确认，不得自行假设、跳过或静默降级；测试与回归两模式同适用。
- **R3 — 跨租户 / 多角色执行前确认**：涉及多角色 / 多租户的用例，每次执行前必须用 `AskUserQuestion` 确认本次账号、角色与 storageState 映射，不得自行假定或沿用上次分配；确认后核对 config 与 `.env.e2e.local` 一致才重跑 auth、再执行。
- **R4 — 用例模板与内容完整**：按云效 12 列模板生成用例——标题三段式 `<页面>-<功能>-<场景或预期>`（标题唯一真源 `test.cases.md`，plan 总表与 spec `test()` 逐字同步）；目录与系统菜单一致、用半角 `|` 分隔、由标题第一段机械决定；前置条件按「登录态 → 数据 → 页面 → 环境」编号写可识别值；步骤 `【n】` 一步一动作（主流程 ≥ 3 步、阻断类 ≥ 3 步，禁止「填写表单」「同上」及 `+` / `→` 合并多动作）；预期 `【n】` 与步骤逐行一一对应，写可观察结果与明确预期值，禁止「符合预期」「正常」「成功」等空话与只写字段名不写值；负责人 / 优先级 / 类型 / 标签 / 是否通过按模板填全。
- **R5 — 增量轮次原地合并**：重新对比 PRD / 补充 PRD / PRD 换版（含用户说「只补文档」）一律原地合并进同一份 `test.plan.md` / `test.cases.md` / xlsx：三方对照代码为主（新 PRD ↔ 既有用例 ↔ 当前代码，冲突以代码为准并按 R2 回问）；新用例续编号追加、既有用例三选一（就地改保留编号 / 废弃旧号 + 新号 / 功能移除整组废弃）、两份文档头部轮次记录各加一行、Coverage Matrix 原地收口、xlsx 全量重生成并跑标题校验。禁止另开「补充用例」章节 / 子表 / 平行文件；完成判据 = `test.cases.md` 主表行数 == `test.plan.md` 映射表行数 == xlsx 行数，且每个编号进 Coverage Matrix。
- **R6 — 文档职责划分**：`docs/test.plan.md` 只写测试计划相关内容（轮次记录、角色与账号映射、用例→spec 映射、关键定位器、API 断言端点、Difficulty、Coverage Matrix）；执行期差异台账、执行期降级记录、失败归因、执行轮次汇总、复盘与提缺陷决策一律写进每次执行产出的 `<test_dir>/<模块>/reports/<yyyyMMdd-HHmm>-<test|regress>.md`（每次新建、不覆盖），不得写进 plan。
- **R7 — PRD 严格对应 + 禁止主动降级与断言放松 + 至少 1 条全链路用例**：① `linkage.map.md` / `test.plan.md` / `test.cases.md` / `test.cases.yunxiao.xlsx` / spec 必须逐条严格对应 PRD + 项目文档（REQ/LINK、业务规则、页面交互、字段定义），Coverage Matrix 双向可追溯，不得凭空扩展、遗漏或改写口径；② **禁止主动降级**——不得因「需要构造数据」「高风险改动基线」「环境基线已满足」等理由自行将 PRD 需求标为 E2E-N/A、跳过或只测空态；造数受阻（如建单 API 报错）必须先 `AskUserQuestion` 回问用户，由用户裁决拆解造数路径或调整范围，不得静默降级；③ **禁止断言放松**——不得以「数据库自洽」的自证断言替代 PRD 明确预期值；Healer 只修定位器 / 等待 / 文案，不得弱化断言（见 `playwright-test-healer.md` *No Assertion Downgrading*）；④ **至少 1 条全链路用例 + 对应 spec**——每个模块必须包含从业务起点到终点、跨角色 / 跨页面 / 跨接口的完整链路用例，不得只用存量单据覆盖末端动作；⑤ 违反即在 Red Flags 停下来回到对应阶段，不得带病交付。

## 模式选择（**强制首步，必做**）

技能被调用后，**必须先用 AskUserQuestion 让用户选择模式**，再继续任何后续步骤（1.0.0 起两模式，用户裁决 2026-12-21）：

| 模式 | 含义 | 后续路径 |
|------|------|---------|
| **回归** | 跑已有的用例：运行 `<test_dir>/<模块>/` 下已存在的 spec，汇总红绿。**不生成、不改用例**；跑出失败后**再问一次**是否进入修复（默认只出报告） | Pre-flight → 选模块 → `cd <e2e_root> && <PKG> playwright test` → 报告 →（失败且用户要修）Phase 3 |
| **测试** | 测没有用例的，或做测试工作：① 范围内**没有 spec** → Plan → Generate → Run → Heal（Phase 0–3）；② 范围内**已有 spec** → 执行并**回写 `test.cases.md` 执行状态**、出测试报告（通过 / 失败 / 阻塞 / 未覆盖，对照用例编号）；③ 混合 → 先跑已有的，再对没 spec 的用例生成；④ **重新对比 PRD / 补充 PRD / PRD 换版**（含用户说「只补文档」）→ 「增量轮次」节原地合并进同一份 plan / cases / xlsx，再按 ② / ③ 执行 | Pre-flight → 选范围 → 探测有无 spec → 按上面四种分支 |

**扫描即询问（R2，强制，测试/回归两模式同适用）**：凡扫描到的差异、缺口或冲突——包括但不限于 PRD 纳入范围与用户预期不一致、`.env.e2e.local` 凭据格式/角色命名不符合 config 约定、`login.accounts[]` 为空、未覆盖的 PRD、环境/DB 不可用、范围有歧义——都必须**先用 AskUserQuestion 询问用户确认**，不得自行假设、跳过或静默降级。模式题只是第一问；扫描发现新差异时随时追加提问。用户裁决 2026-12-21（铁建投第二租户凭据曾因小写命名 + accounts 为空被漏用）。

**跨租户执行前确认账号与角色（R3，强制）**：凡用例涉及跨租户 / 多角色（如招标方 A、投标方 B、越权对照 C），**每次执行前必须用 AskUserQuestion 向用户确认**：本次用哪几个账号、各自扮演什么角色、对应哪个角色名 / storageState；不得自行假定角色映射，也不得直接沿用上次的分配。确认后再核对 `login.accounts[]` 与 `.env.e2e.local` 中对应角色的凭据，一致才重跑 auth、再执行。回归与测试模式同适用。用户裁决 2026-12-21。

**R7 详述与裁决由来（PRD 严格对应、禁止主动降级与断言放松、至少 1 条全链路用例；强制，主会话与所有 Planner / Generator / Healer 代理每次执行必须遵循）**：用户裁决 2026-12-28（起因：supplier-fee 模块把 LINK-06 主动标 E2E-N/A、造账单 API 500 后复用存量单据并放松为自证断言 `rate>0` + 用流水自带 `rate` 反算金额，导致费率选档、历史补扣执行等核心需求未覆盖）。
1. **严格对应**：`linkage.map.md` / `test.plan.md` / `test.cases.md` / `test.cases.yunxiao.xlsx` / spec 必须逐条严格对应 PRD + 项目文档（REQ/LINK、业务规则、页面交互、字段定义），在 Coverage Matrix 双向可追溯，不得凭空扩展、遗漏或改写 PRD 口径。
2. **禁止主动降级**：不得因「需要构造数据」「高风险改动基线」「环境基线已满足」等理由自行将 PRD 需求标为 E2E-N/A、跳过或只测空态；造数受阻（如建单 API 报错）必须先 `AskUserQuestion` 回问用户，由用户裁决拆解造数路径或调整范围，不得静默降级。
3. **禁止断言放松**：不得以「数据库自洽」的自证断言替代 PRD 明确预期值（如只断言 `rate>0` 再用流水自带 `rate` 反算金额，无法证明命中了哪一档）；Healer 只修定位器/等待/文案，不得弱化断言。
4. **至少 1 条全链路用例 + 测试代码**：每个模块必须包含至少 1 条从业务起点（如发起应收 / 创建账单）到终点（审批 / 扣费 / 余额与流水 / 供货商侧可见）的跨角色、跨页面、跨接口全链路用例，并配套 spec，不得只用存量单据覆盖末端动作。
5. 违反以上任一条即属 Red Flag，必须停下回到对应阶段，不得带病交付。

**R7 配套硬规则：反空壳 / 断言密度自检 + 受控 DB 造数纪律（所有项目通用）**

1. **反空壳与断言密度自检**：Generator 写完每条 spec、Healer 每次修复后，逐条自检——`expect` 数 **≥ 步骤数 − 1**；禁止用枚举全集 `toContain`、truthy / 非空判断、丢弃返回值的 `void` 调用、数据库自洽反算等"为全绿放宽断言"的写法。不达标即视为空壳用例，必须补齐真实断言再交付（与 R7③ 禁止断言放松配套）。
2. **受控 DB 造数与复原**：只读 DB 助手之外若需写库构造前置数据或临时修改配置，必须同时满足——① **授权闸门**：显式环境变量开关 + 目标库白名单双校验，非白名单库一律拒绝，且逐条高风险写操作由用户明确授权；② **参数化写**：所有写 SQL 参数化，不拼接外部输入；③ **统一复原**：快照原值，复原动作挂 `test.afterEach` / `finally`（不要放在可能被中途冲刷的局部闭包里），临时配置与造数数据按快照复原；④ **基线防污染**：依赖"候选为空 / 基线为 0"的用例，执行前检查并清理遗留的本次项目造数残留（按约定 seed 前缀识别），不得用历史残留单据跑基线；⑤ **断言口径**：金额 / 余额 / 累计等受环境与其他数据影响的字段，写操作用**前后差值**断言，不依赖固定余额值。

**AskUserQuestion 模板**（模式题直接复用；**模块题的选项必须先扫描生成**——`LS`/`Glob` 列出 `<test_dir>/` 下子目录，排除基建目录（fixtures、auth、specs、.auth、node_modules 等），把业务模块目录作为 options；目录很多时列前 3-4 个 + 「全量」；测试模式每个模块选项的 description 注明「已有 N 条 spec」或「尚无 spec」）：

```json
{
  "questions": [
    {
      "question": "这次是回归还是测试？",
      "header": "执行模式",
      "options": [
        {"label": "回归：跑已有用例", "description": "运行 <test_dir>/<模块>/ 下已存在的 spec，汇总红绿；不生成、不改用例；有失败再问是否修复"},
        {"label": "测试：没有用例的 / 做测试工作", "description": "范围内没 spec 的走 Plan→Generate→Run→Heal；已有 spec 的执行并回写 test.cases.md 执行状态、出测试报告"}
      ],
      "multiSelect": false
    },
    {
      "question": "目标范围",
      "header": "目标模块",
      "options": [
        {"label": "<模块A目录名>（已有 N 条 spec）", "description": "<test_dir>/<模块A>/，<一句话说明>"},
        {"label": "<模块B目录名>（尚无 spec）", "description": "<test_dir>/<模块B>/，<一句话说明>；测试模式下将走 Plan→Generate"},
        {"label": "全量 <test_dir>/", "description": "<test_dir>/** 下所有业务模块（不含 auth / fixtures）"}
      ],
      "multiSelect": false
    }
  ]
}
```

测试模式下若范围内「部分有 spec、部分没有」，追加一题：「已有 spec 的先跑，缺的再生成（推荐）」/「只跑已有的」/「只生成缺的」。用户给了用例编号清单（如 TC-PRJ-01～29）时，测试模式只执行 / 生成清单内的用例，其余不碰。

**未明确时的兜底** — 若用户直接说"跑一下"而无具体指向：按**回归**处理，目标取 `<test_dir>/` 下扫描到的第一个业务模块（多个时用上面的模块题让用户选）。说"测试"或给了模块 / 用例清单但该范围没有 spec：按**测试**走生成分支。**两模式都必须先问**，不要凭「跑一下」猜成修复或生成。

输入（测试模式的生成分支）：目标模块（如 `销售合同` / `<views_root>/contract/sale`）或用例编号清单。未提供时先从 `<views_root>/` 推断候选并与用户确认。产出目录命名 `<test_dir>/<views域名>-<子模块>/`（如 `contract/sale` → `tests/e2e/contract-sale/`）。

## Pre-flight（每次必做）

1. **执行目录与依赖（先于一切命令）**：读 `project.e2e_root`，确认 `<e2e_root>/package.json` 含 `@playwright/test`、`@types/node`、`typescript`（后两者是 tsc 校验必需，缺了必报 `Cannot find name 'process'`）、`mysql2`（1.0.0 DB 助手驱动，`db_verify.enabled` 时需要），`<e2e_root>/playwright.config.ts` 存在、`node -v` ≥ 18。任一缺失 → 先补（缺依赖 → `cd <e2e_root> && npm install`；缺 `@types/node` / `typescript` → `cd <e2e_root> && npm i -D @types/node@20 typescript`；缺 `mysql2` → `npm i -D mysql2`；缺 config → 跑 `/wl-e2e:init`；Node <18 → `cd <e2e_root> && nvm use`（有 `.nvmrc`）或 `export PATH="$HOME/.nvm/versions/node/vX/bin:$PATH"`——**不要在 <18 下硬跑**，只报 `firstError ??=` 语法错误，且 `pree2e` 守卫不覆盖 `npm exec`）。此后所有 playwright 命令一律 `cd <e2e_root> && <PKG> playwright ...`，**不要在项目根直接跑**。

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

3. **令牌新鲜度（按角色 × 目标库）**：角色清单以 `fixtures/roles.ts` 运行期解析结果为准（config `login.accounts[]`，为空 = 单角色 `DEFAULT`；`storage_state` 里的 `<DB>` 已按当前 `E2E_DB_DATABASE` 替换成 `.auth/test/` 或 `.auth/preprod/`）；每个角色的 `storage_state` 距上次生成超过 ~30 分钟 → 先删掉这些文件，重跑登录 spec（`cd <e2e_root> && <PKG> playwright test auth --reporter=line`，每个角色各落盘一份到当前库目录；登录实现见 `frontend.fixtures_auth`）。用户刚改过角色清单（config 加了项）或**刚切了 `E2E_DB_DATABASE`**（另一库的登录态还没落盘）→ 同样重跑登录 spec 即可，不用重跑 init。refresh-token 有轮换：任何一次刷新后旧文件即失效。**刷新必须在派发代理之前由主会话做**：代理在 MCP 浏览器里用 `browser_set_storage_state` 加载**默认角色**的文件（只传路径；需要切角色时加载对应角色的文件），**任何代理都不得用 `browser_type` 输账号密码**——密码会进工具调用参数 / transcript。
4. 确认 `<e2e_root>/playwright.config.ts`：chromium、`headless: false`（用户要看浏览器）、`workers: 1`、`launchOptions.executablePath` 读取 `E2E_CHROMIUM_EXECUTABLE`（缺失此项时复用不生效，先补上）。1.0.0 起 config **不再全局注入 storageState**——登录态由 `frontend.fixtures_session` 按角色注入；若 config 里还有全局 `storageState` 注入，说明是旧模板生成的，按 `references/playwright-config-template.ts` 重生成（备份旧的）。
5. 定位模块：读 `<views_root>/<域>/` 的 index.vue 与共享组件，记下路由 URL（hash 模式，`#/xxx`；history 模式按项目 config 的 traps_extra）和菜单路径。
6. **联动资产新鲜度**（仅测试模式的生成分支）：`<e2e_root>/<test_dir>/<模块>/docs/linkage.map.md` 若已存在，检查其头部「模块信息」里的后端 Service 文件与 PRD 版本是否仍是当前版本（后端大改/PRD 换版 → 重跑 Phase 0 增量更新；未变 → 直接复用，跳过 Phase 0）。**PRD 有增减或换版时，plan / cases 不走"新建"，走「增量轮次」节原地合并进同一份文档。**
7. **环境健康**（跑测试模式）：测试环境慢窗口（API 单请求超过 `health_check.slow_threshold_ms` / 页面卡加载）会让全量连环超时——先 curl 探 `.env.e2e.local` 的 `E2E_BASE_URL`（config `health_check.url` 只是文档引用）延迟，异常时告知用户择时重跑或加 `--retries=2`，不要盲目归因为用例缺陷。若响应头带 `Content-Disposition: attachment` 说明是 OSS 桶直连非 Web 入口，要在 env 里改成浏览器实际访问的自定义域名。
8. **playwright-test MCP 可用性**（测试模式的生成分支与修复必做；纯回归 / 只执行可跳过）：planner / generator / healer 的 `tools:` 全部依赖 `mcp__playwright-test__*`（Playwright 自带 test-runner MCP，插件不内置）。**本插件 MCP 一律项目级、`.mcp.json` 跟 e2e_root 走**：init 在 `<e2e_root>/.mcp.json` 生成注册，两种布局内容一致（`node node_modules/@playwright/test/cli.js run-test-mcp-server --config playwright.config.ts`，args 相对 e2e_root，随仓库入库，同事 clone 即可用）。**Claude Code 启动 MCP 子进程的 cwd = 会话启动目录**，`.mcp.json` 的相对路径按它解析——所以子目录布局下 **Claude Code 必须从 e2e_root 启动**（`cd e2e && claude`）：0.2.4 及之前文件放 git 根、args 写 `e2e/...`，从 `e2e/` 启动时 Claude Code 会向上读到它却以 `e2e/` 为 cwd，拼成 `e2e/e2e/node_modules/...` → `MODULE_NOT_FOUND` → `CONNECTION_CLOSED`（实测从 `e2e/` 启动 0/3 成功、从根启动 6/6 成功），用户「反复重进」只是碰巧换了目录；根布局下两者相同。**不要用 user 级 `npx playwright run-test-mcp-server`**：它跟全局 playwright 版本走、从 git 根启动时 cwd 下没有 config——子目录布局下没有 config，`browser_*` 必须先 `*_setup_page`（依赖 config），实测 `browser_navigate` 直接报 `Must setup test`，`test_list` / `test_run` 还会扫到整仓其它 `*.spec.ts` 并因全局 / 本地两份 `@playwright/test` 报 `did not expect test.use()`（0 tests，`--config` 也救不了），整条浏览器链路不可用；根布局下虽能跑，版本也与项目锁的不一致。检查顺序：⓪ 子目录布局下 `pwd` 必须是 `<e2e_root>`——不是 → **停止**，提示用户从 e2e_root 重启 Claude Code（在原目录重进多少次都一样；退出前先让在跑的子代理落盘）；① `<e2e_root>/.mcp.json` 有 `mcpServers.playwright-test` 且 args 为本地 cli + `--config`（路径相对 e2e_root），没有 → 重跑 `/wl-e2e:init`；② 当前会话工具列表有 `mcp__playwright-test__browser_navigate`，没有 → **提示用户从 e2e_root 启动 Claude Code 并批准项目 MCP 后再跑**（不是单纯「重启」：启动目录不对重启无效）；③ 本机若有同名 user 级注册（`~/.claude.json` 的 `mcpServers.playwright-test`）→ 建议删除 `claude mcp remove playwright-test -s user`，不要留两份。任一不满足都**停止，不要降级成纯看代码生成**——没有真浏览器验证，反绿化五禁令形同虚设。可用性以在 e2e_root 下 `test_list` 能列出测试为准，不看 `claude mcp list` 的 Connected。连接失败先看日志 `~/Library/Caches/claude-cli-nodejs/<会话目录 slug>/mcp-logs-playwright-test/*.jsonl`（Claude Code 按启动目录分目录存，错误原文在里面）。
9. **DB 连通（`db_verify.enabled` 时，回归与测试都做）**：`cd <e2e_root> && <PKG> playwright test auth -g DB --reporter=line`——不通则告知用户（看错误里的 host / 库名：本机不在白名单、库名错、或 `.env.e2e.local` 未填），**不要因此中止**：联动用例的 DB 分支会自动退化 API-only，报告里注明「DB 验证本次不可用」。切库用 `E2E_DB_DATABASE=preprod`，跑前和用户确认目标库。
10. **单浏览器 / 数据保留约定（1.0.0）**：`grep -l "from '@playwright/test'" <test_dir>/<模块>/**/*.spec.ts` 应为空（业务 spec 必须从 `fixtures/session` 导入 test，否则那条用例会新开窗口）；`grep -n "newPage()\|newContext(" <test_dir>/<模块>/**/*.spec.ts` 应无测试体内的命中。`<test_dir>/<模块>/` 下任何 spec 不应含 afterEach / afterAll 清理数据的逻辑（数据保留，用户裁决）——发现即按 Generator 规则修正，而不是放行。

## Phase 0 — Linkage Miner（playwright-linkage-miner 代理，仅测试模式的生成分支且资产缺失/过期时）

产出 `<test_dir>/<模块>/docs/linkage.map.md`（落盘资产，Planner/Generator 的输入；`docs/` 不存在先建）：第 1 节 REQ 清单（PRD 提取）+ 第 2 节 LINK 联动矩阵（后端 Service 挖掘：正向回写/反向扣回/反向拦截/MQ 同步，每条带 `文件:行号` 证据与置信度；**验证方式含双列——API 与 DB（`表.字段 → 期望变化`，状态列标枚举常量名而非数字码，回写列从对方 ServiceImpl 反查）**，双验证规则起生效）+ 第 3 节运行时探索记录 + 第 4 节待人工确认项。只读代码不跑浏览器；形态与分组见 miner 代理内说明（项目内若已有已验证的 linkage.map.md，参照其表格列与写法）。

**停滞回退**：子代理停滞两次 → 主会话直接挖掘（Grep 后端 Service 的跨模块调用 + PRD 逐条提炼），产物格式不变。

## 跑已有用例（回归 / 测试模式的执行分支）

**目标模块校验**：路径必须落在 `<test_dir>/<已存在模块>/`；若用户给的是 `<views_root>/...` 源码路径，先映射到对应 `<test_dir>/<视图域>-<子模块>/`。找不到对应目录 → 用 AskUserQuestion 列出 `<test_dir>/` 下已存在的子目录让用户选。用户给了用例编号清单时用 `-g "<编号前缀>"` 只跑清单内的。

### 步骤 1：实跑

```bash
# 有头，用户可观览；整次运行一个浏览器进程、一角色一窗口（fixtures/session.ts）。所有命令在 e2e_root 下执行；npm 必须带 --
cd <e2e_root> && <PKG> playwright test <test_dir>/<模块> --reporter=line
# 只跑用例编号清单（如 TC-PRJ-01 ～ 29）
cd <e2e_root> && <PKG> playwright test <test_dir>/<模块> -g "TC-PRJ-" --reporter=line
# 全量
cd <e2e_root> && <PKG> playwright test --reporter=line
```

收集失败现场（模板 config 把每个模块目录变成一个 project，产物按模块落盘；老布局单目录也兼容）：
`find <e2e_root>/<test_dir> -path '*/test-results/*' -name error-context.md`——含失败用例的现场快照与控制台日志。
reporter 里的 `[项目名]` 是模块目录名（老布局根级 spec 为 `[root]`），**不是** `[chromium]`。Playwright 每次运行开始会清空各 project 的 `test-results/`（包括本次没跑的模块），产物是瞬时的。

### 步骤 2：按模式分支

- **回归**：按下方模板汇总 pass/fail 列表 + 各用例耗时，**落盘 `<test_dir>/<模块>/reports/<yyyyMMdd-HHmm>-regress.md`**（终端同步输出同一内容；1.2.0 起回归也留档，之前只有终端输出）后结束。有失败时**用 AskUserQuestion 问一次**「有 N 条失败，是否进入修复？」（修 → Phase 3 Healer；只出报告 → 结束）。不问就修 = 越权。
- **测试（已有 spec 的分支）**：跑完把每条用例结果回写 `<test_dir>/<模块>/docs/test.cases.md` 的「执行状态」列（`✅ 通过` / `⚠️ 未通过（原因）`），同步重生成 `docs/test.cases.yunxiao.xlsx`，并产出 `<test_dir>/<模块>/reports/<yyyyMMdd-HHmm>-test.md`（**每次新建、不覆盖**，历史保留）；有失败且用户要修 → Phase 3。
- **测试（生成分支）**：不在本节，走 Phase 0 → 1 → 2 → 3。

### 报告模板

两种模式**都落盘**到 `<test_dir>/<模块>/reports/`（不存在先建），文件名 `<yyyyMMdd-HHmm>-<模式>.md`——后缀 `regress`（回归）/ `test`（测试），时间取本次运行开始时刻，**每次新建、不覆盖**（旧布局的单文件 `test.report.md` 已废弃）；终端同步输出同一内容。头部「前次」行指向 `reports/` 里上一份同模式报告（没有写「无」），便于看趋势。

回归模式：

```
== 回归报告 ==
时间: <yyyy-MM-dd HH:mm>    前次: <reports/ 上一份 *-regress.md 的文件名（通过 X/Y）| 无>
模块: <e2e_root>/<test_dir>/<模块>
命令: cd <e2e_root> && <PKG> playwright test ... --reporter=line
浏览器: 单进程，角色窗口 <列出本次用到的角色>
DB 验证: <ok host/库名 | 本次不可用（原因），已退化 API-only>
通过: X / Y   失败: Z   跳过: W
失败清单: <用例名 → 失败原因摘要>
磁盘现场: <e2e_root>/<test_dir>/<模块>/test-results/<失败用例>-*/error-context.md
数据: 保留（前缀 <本次 seed 前缀>），未清理
下一步: <进入 Phase 3 Healer（用户已确认）| 结束>
```

测试模式：

```
# 测试报告 · <模块> · <yyyy-MM-dd HH:mm>
前次: <reports/ 上一份 *-test.md 的文件名（通过 a/总数 N）| 无>
范围: <用例编号区间 / 全量>    目标库: <test|preprod>    角色: <...>
| 用例编号 | 用例名称 | 结果 | 备注（失败原因 / 阻塞 / 未覆盖） |
| TC-xx-01 | ... | ✅ / ⚠️ / ⛔ / ⬜ | ... |
汇总: 总数 N，通过 a，失败 b，阻塞 c，未覆盖 d（有计划无 spec 的）
未覆盖明细: <编号 → 原因>
```

报告同时是 `docs/test.cases.md` 执行状态的镜像，两者必须一致。

## 增量轮次 — 重新对比 PRD / PRD 换版 / 补充 PRD（1.2.2 起强制：原地合并，不另开章节）

**触发**：用户说「重新对比 PRD」「又补了 N 份 PRD」「PRD 改了」「再检查一遍需求」，或 Pre-flight 第 6 条发现 PRD 版本 / 后端 Service 变化。**用户说「只补文档」也走本规则**——「补」的是同一份 plan / cases，不是另写一份补充材料。起因：铁建投第二轮曾另开「## 补充用例」章节 + 6 张子表，plan 映射表停在 27 行、Coverage Matrix 的 N/A 与主表脱节；用户裁决 2026-12-22：**不管几次检查需求都要汇总在一起**。

**必做（按序）**：
1. **全量 diff——三方对照，代码为主（1.2.4）**：**新 PRD ↔ 既有用例（旧 PRD 的落地）↔ 当前代码**（前端 `views` 组件 + 后端 Service + `docs/linkage.map.md`），不是只拿新旧 PRD 互比。产出三类条目——新增 REQ / 变更 REQ / 废弃 REQ，以及 LINK 增减。**PRD 与代码冲突以代码为准**写用例（代码才是实际行为），冲突点按 R2「扫描即询问」列给用户（PRD 改了代码没跟上 = 开发缺口，不臆造用例、不按旧 PRD 写）。既有用例**每一条**都要拿当前代码重新核一遍定位器 / 状态值 / 接口，不只核 PRD 动了的部分。只加不改 = 没对比。
2. **同一张表原地合并**：新用例**续编号**（沿用既有编号体系，不重置、不复用），作为新行追加进 `docs/test.cases.md` **唯一主表**与 `docs/test.plan.md` **唯一映射表**，列与既有行完全一致、不换表头。既有用例按变更性质分三种处置（1.2.4）：
   - **就地改（测什么没变，步骤 / 预期 / 定位器 / 状态值变了）** → 保留编号，就地改步骤与预期，执行状态改 `⬜ 待重跑`；云效 update 模式按编号重建，历史可追溯。**默认走这种。**
   - **废弃 + 新建（测什么变了：需求改成另一件事，同一编号承载不了新含义）** → 旧编号行**保留**、状态 `⛔ 废弃（原因：需求变更为 X）`、spec 对应 `test()` 移除；新含义用**新编号**写进主表。轮次记录「变更 / 废弃 / 新增」三列如实各记一笔。
   - **移除功能** → 该功能下所有用例 `⛔ 废弃（原因：功能已移除）`、spec 对应 `test()` 全部移除，Coverage Matrix 该 REQ 标「已移除（第 N 轮）」。
   废弃行一律**不删**（编号不复用、历史留痕）。
3. **轮次记录**：两份文档头部「轮次记录」表各追加一行（轮次 | 日期 | 输入 PRD | 新增 | 变更 | 废弃 | 执行），历史裁决（如「原裁决只补文档，后授权执行」）也写在这一行。
4. **Coverage Matrix 原地更新**：新 REQ / LINK 行加上；早先标 E2E-N/A 的条目若本轮被覆盖，改为承接用例编号并注「第 N 轮覆盖」。
5. **xlsx 全量重生成**（R1 / R4）并跑标题校验；变更用例交 Healer，新增用例走 Phase 2。
6. **合并完成判据**：`test.cases.md` 主表行数 == `test.plan.md` 映射表行数 == xlsx 数据行数；每个编号都出现在 Coverage Matrix；spec `test()` 标题与 cases.md 逐字一致。任何一处对不上 = 合并未完成。

**禁止**：另开「补充用例」二级章节 / 子表；只更新 Coverage Matrix 不更新映射表；新轮次换表头或列；另建 `test.plan.v2.md` / `test.cases.round2.md` 之类平行文件；用户说「只补文档」时跳过 plan 映射表。

## Phase 1 — Planner（playwright-test-planner 代理）

提示词必备要素：**以源码为准**（列表/表单/详情组件 + API 目录）、浏览器只做轻量验证（**严禁打开重型新增抽屉**，曾致连续三次流式停滞）、**环境/运行时差异探测与分叉**——构建期 `.env` 可能被部署侧运行时配置覆盖（须以目标环境实际生效值为准，不要只读构建 env）；同一功能可能因环境开关在不同环境显示不同入口/按钮，须按目标环境探测后写分叉用例；验证码按「前后端开关决策树」处理（后端不校验 → 放行校验接口，后端校验 → 真实识别，见 `known-traps.md`）；多租户按「按名称换 tenantId → 请求头携带 → storageState 缓存」链路设计登录与隔离断言，切库/切租户须保持一致；seed 优先用现成的 `<test_dir>/seed.spec.ts`（存在时）、计划存 `<test_dir>/<模块>/docs/test.plan.md`（含用例→spec 文件映射、依赖顺序、API 断言、Difficulty；`docs/` 不存在先建）。**输入含 Phase 0 联动资产**：每条用例带 `Covers: REQ-xx/LINK-xx`（REQ 编号允许直接用项目测试指南的用例编号，如 `TC-PRJ-01`，便于双向对照），计划末尾出 **Coverage Matrix**（REQ/LINK → 承接用例 双向可追溯；禁止以「需构造数据/高风险」自行标 E2E-N/A，标 N/A 必须先 AskUserQuestion 经用户裁决；项目内已有已验证 plan 时参照其 §Coverage Matrix）。跨模块 / 跨角色联动用例单独成 suite（形态 C，见 Generator 节）。**多角色项目（`login.accounts` 多于一个）**：每条用例的步骤必须标角色（`[A]` / `[B]`），联动用例的步骤**严格按业务先后顺序写**（如 A 建计划 → A 发布 → B 去投标 → A 审批），不得为了"并行"调换顺序；数据依赖只写「谁创建、谁消费」，**不写清理**（数据保留，用户裁决 2026-12-21：只有删除类用例本身会删自己造的数据）；seed 命名统一带本次运行前缀 `e2e{MMdd-HHmm}-`（唯一名约束靠它规避），不复用历史数据。

**计划三轮检查（探索 PRD + 代码，必须跑满 3 轮，每轮修完再进下一轮）**：

计划用例必须同时覆盖以下**五类**（缺一类不得进入下一轮；逐条对照 PRD 全部章节与当前前后端代码，不得只按页面按钮列功能点）：
1. **功能能跑通**：每个菜单/按钮/入口/API 的正向主流程（谁操作、什么数据、产生什么结果与回写）。
2. **算得对**：计算口径、精度与四舍五入、费率/档位匹配与快照、余额/累计/可开票余额/按月汇总期初期末等式、金额前后差值；预期写 PRD 明确值，禁止自证断言。
3. **拦得住 / 不**：校验拦截、错误文案与业务码、幂等（不重复生成）、权限与租户隔离，以及「审批照常成功但不扣费」这类**不产生副作用**的分支。
4. **边界和空态对不对**：边界值（上限/下限/0/超位数/时间倒挂）、重复作废或重复登记、空列表/空筛选/空导出提示、无流水/无账户展示、超批量上限拒绝、临时配置与造数复原。
5. **完整流程**：至少 1 条从业务起点到终点、跨角色 / 跨页面 / 跨接口的全链路用例（R7④），不得只用存量单据覆盖末端动作。

| 轮次 | 检查对象 | 通过判据 |
|---|---|---|
| 第 1 轮 | **五类覆盖度**：逐条 PRD（含 §业务规则 / 校验 / 错误文案 / 场景）+ 源码按钮/操作/API + 既有用例三方对照，逐类列缺口并补齐用例与 Coverage Matrix | 五类均有承接用例；Coverage Matrix 无遗漏行（每条 REQ/LINK 有承接用例或经回问的 N/A）；每条标题符合三段式（页面-功能-场景或预期，见云效模板第 2 条） |
| 第 2 轮 | **定位器与断言真实性**：计划引用的 placeholder/label/按钮/抽屉/错误文案逐条源码 grep 核实；断言是否写 PRD 明确预期值而非数据库自洽自证 | 无臆造定位器、无自证断言；PRD 与代码冲突已按 R2 回问并按代码事实落案 |
| 第 3 轮 | **依赖与顺序 + 收口**：数据依赖（谁创建、谁消费；**不清理**）、执行顺序（workers=1 按文件名字母序；联动用例内部步骤严格按业务顺序、每步标角色）、API 端点拼写、seed 前缀、临时配置复原 | cases.md 主表行数 == plan 映射表行数 == xlsx 行数；每个编号进 Coverage Matrix；spec 标题逐字一致 |

**停滞回退**：Planner 停滞两次 → 主会话直接按源码产出计划（grep 组件结构 + API 文件，浏览器只轻量验证路由），不再依赖子代理；**主会话接管同样必须产出并双向同步 `test.cases.md`，不得因回退省略**。

**用例清单表（默认产出，强制）**：生成计划的同时，必须在同一目录产出 `<test_dir>/<模块>/docs/test.cases.md`（与 `test.plan.md` 同在 `docs/`，**不放模块根**），作为「一表看全」的对照审核依据。三线表，每行一条用例，采用「精简执行单」模板，列固定为：`用例编号 | 用例名称 | 前置条件 | 测试步骤 | 预期结果 | 执行状态`（前置条件取 Data dependencies；测试步骤/预期结果取该用例编号步骤的 Action / Expected·Assert，多步用 `<br>` 连接）；表后附汇总（总数 / 通过 / 未通过 / 未生成）。状态取值 `⬜ 未生成`（计划阶段默认）/ `🟡 已生成（待执行）`（Generator 落盘后）/ `✅ 通过` / `⚠️ 未通过（原因）`（跑测 / Healer 后回写）。
**Excel 交付（强制）**：用例清单 Markdown 表格可读性差——除 `test.cases.md` 外，必须在同目录（`<模块>/docs/`）同时产出 **`test.cases.yunxiao.xlsx`**（按云效模板格式，见下节），这是唯一 Excel 交付物；旧的 `test.cases.xlsx` 已废弃、不再生成（用户裁决 2026-12-21）。用例增删或 Phase 2/3 回写状态后必须同步重生成该 xlsx，否则视为交付未完成。以后所有新需求测试都按此新模板生成。

**云效用例表格模板（内置于 e2e，Phase 1 强制同步产出）**：本流水线把云效导入模板固化在规则中，不依赖外部样例文件。**Phase 1 Planner 产出 `test.plan.md` 的同时，必须同步产出同目录 `test.cases.yunxiao.xlsx`**——这是 e2e 的内置功能，不是可选动作。`test.cases.md` 保留为内部清单，二者逐行同步；旧 `test.cases.xlsx` 已废弃、不再生成（用户裁决 2026-12-21）。

**表头（12 列，固定顺序）**：
`用例编号 | 标题 | 目录 | 负责人 | 前置条件 | 步骤描述 | 预期结果 | 关联需求 | 优先级 | 类型 | 标签 | 是否通过`

**各列格式（强制）**：
1. **用例编号**：与 `test.cases.md` 的用例编号一致（如 `TC-01`、`TC-SC-01`）。
2. **标题（三段式，1.2.1 起强制；用户裁决 2026-12-22）**：`<页面>-<功能>-<场景或预期>`，半角 `-` 分三段、**段内不再出现 `-`**（段内用 `/` `→` `、` 等其他符号）。**第一段「页面」**取系统菜单名（与「目录」列最后一级一致：`项目管理` / `招标计划` / `在投项目` / `投标管理` / `招标申请` / `招标报价` / `定标管理` / `中落标管理` / `评分管理`）；跨页面用例写模块层名（`招投标详情` / `招投标全链路` / `招投标列表` / `招投标库表`），恰好两个页面用 `/` 连（`招标报价/在投项目`）。**第二段「功能」**写操作或区域（`新增` / `审核` / `发布` / `列表` / `详情` / `打分配置` / `导出`）。**第三段「场景或预期」**写「什么条件下」或「结果是什么」，至少其一、两者都写更好；多角色用例带角色（`A 审批通过后 B 的…`）；状态词用字典 label（待审批 / 已审核 / 报名中），不用代码枚举名。**禁止**：裸名词（`项目审核`）、`+` 号合并两步（写清先后或拆两条）、以「测试」结尾、括号补充（LINK 编号等细节放 plan 的 Covers 列，场景细节写进第三段）。**长度不限**（典型 15–40 字）。合格示例：`项目管理-审核-待审批项目行内审核通过后状态变已审核` / `招标计划-新增-公告起点晚于投标截止时保存被阻断并提示时间倒挂` / `投标管理-编辑-A 审批通过后 B 的报价与附件锁定仅保证金可改` / `评分管理-评分单-得分率 90% 为 5 星、89.99% 降为 4 星的门槛边界`。反例：`项目审核`（裸名词）、`内部审核 + 投递`（两步合并）、`项目审核（UI 按钮）`（括号补充）。`test.cases.md` 的「用例名称」与 xlsx「标题」是同一文本，**它是标题的唯一真源**：plan 总表标题列、spec 的 `test()` 标题必须逐字 = `TC-xx <用例名称>`（参数化用例写 `TC-xx <参数值> <第三段>`），generator / healer 不得在 spec 标题里加括号细节——要加先改 cases.md 再同步。
3. **目录**：与系统当前菜单一致，用**半角 `|`**（`0x7c`，非全角 `｜`）分隔层级，如 `招标中心|项目管理`、`投标中心|投标管理`、`供应商管理|评分管理`。**由标题第一段机械决定**（1.2.3，用户裁决 2026-12-22 方案 B）：页面名 → 其所在 `<中心>|<页面>`；第一段是模块层名（招投标详情 / 全链路 / 列表 / 库表 / 页面）或 `A/B` 双页面 → `招标中心|招投标-跨模块`（其他模块 `<中心>|<模块>-跨模块`）。**跨页面用例不许塞进单页面目录兜底**；映射表与导入前校验命令见 `yunxiao-import-cases` skill §3.1 / §3.2，生成 xlsx 后、导入前都跑一遍。
4. **负责人**：默认 `scc`。
5. **前置条件**：用 `1.` `2.` 编号逐条换行，按「**登录态 → 数据 → 页面 → 环境**」排序；数据前置必须写**可识别值**（名称 / 编号 / 金额 / 当前状态标签），依赖其他用例写「`TC-xx 完成后` + 该数据名称」，不许只写编号；多租户场景必须写明哪个租户登录、进入哪个菜单、需要什么前置场景（如 `1.<角色>登录，进入<中心>|<菜单>\n2.<角色>已建<可识别名称的前置数据>并审核通过`）；需要特定配置的写清配置项。
6. **步骤描述**：模拟真人操作，每条用 `【1】` `【2】` 编号并换行（全角方括号），**一步一动作**（进入页面 / 点击 / 输入 / 选择 / 勾选 / 弹窗确认 / 刷新 / 悬浮 / 查看详情各算一步，「点按钮→弹窗确认」必须拆两行）；按钮 / 列头 / 标签 / 字段名用「」引用页面实际文案，输入值写具体（数字写数值、日期写日期、文本写内容、选择写选项全名），禁止「填写表单」「同上」及 `+` / `→` 合并多动作；跨角色步骤行首标 `[A]` / `[B]`（单角色不标），非 UI 操作行首标 `【API】` / `【DB】` 并写接口方法+路径+关键参数或表+条件；首步写菜单路径进入页面，列表类第二步写筛选或搜索（含输入值）；主流程与阻断类均 **≥ 3 步**（进入 → 操作 → 查看 / 触发前状态 → 触发）。
7. **预期结果**：同样用 `【n】` 编号换行，**编号与步骤逐行一一对应**，每行写可观察结果（文案原文 / 状态标签文字 / 字段值 / 按钮有无 / 弹窗标题 / 提示原文）；状态扭转类同时写 UI 标签 + 接口字段值，阻断类写提示原文 + 状态保持 + 列表条数不变；禁止「符合预期」「正常」「成功」这类空话，禁止只写字段名不写值。
8. **关联需求**：留空；**优先级必填 `P1`**（云效选项 P0/P1/P2/P3，核心流程可 P0）；**类型必填 `自动化测试`**（云效选项之一：功能测试/自动化测试/接口测试/冒烟测试/回归测试等），不得留空——云效导入模板这两列可填且应填。
9. **标签**：迭代标识（如 `招投标E2E`）。
10. **是否通过**：按云效该字段选项填 **`已通过` / `未通过`**（不带 emoji），与 `test.cases.md` 状态对应（✅ 通过 → 已通过；未生成/未通过 → 未通过）。云效导入不认识 `✅ 通过` 等 emoji 写法。

**示例行**（照此格式生成；单元格内目录分隔符为半角 `|`，此处 Markdown 转义写作 `\|`）：

| 用例编号 | 标题 | 目录 | 负责人 | 前置条件 | 步骤描述 | 预期结果 | 关联需求 | 优先级 | 类型 | 标签 | 是否通过 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| TC-01 | 项目管理-列表工具栏与列头展示 | 招标中心\|项目管理 | scc | 1.测试A(招标方)登录，进入招标中心\|项目管理 | 【1】打开项目管理列表，查看工具栏与列头 | 【1】新增项目/字段配置/导出按钮可见；列头含项目编号、审核状态、项目状态 |  |  |  | 招投标E2E | ✅ 通过 |

> 回写纪律：Phase 2 生成 spec、Phase 3 修复复跑导致状态变化时，必须同步回写 `test.cases.md` 并重生成 `test.cases.yunxiao.xlsx`（含编号与「是否通过」），否则视为交付未完成。

> **xlsx 生成与全量校验（Phase 1 必用，重生成 / 导入前必跑）**：用插件内置通用脚本 `skills/yunxiao-import-cases/scripts/gen_cases_xlsx.py` 从 `docs/test.cases.md` 唯一主表生成并校验（目录映射从项目 config 的 `yunxiao.case_dirs` 读取，不硬编码业务页面；校验含标题三段式/空段/括号/`+`/`→`/第一段长度、步骤 ≥3 且步骤与预期逐行对应、编号唯一、列数=6、目录与标题第一段机械一致、状态映射）：
> ```bash
> python3 -I <plugin>/skills/yunxiao-import-cases/scripts/gen_cases_xlsx.py <模块目录>              # 生成 + 全量校验
> python3 -I <plugin>/skills/yunxiao-import-cases/scripts/gen_cases_xlsx.py <模块目录> --check-only  # 仅校验已有 xlsx（导入前）
> ```
> 不过关的回 plan 改标题 / 步骤、同步 cases.md，再重生成 xlsx；不得带病交付。

**双向同步（强制）**：`test.cases.md` 与 `test.plan.md` 逐条一一对应、双向同步——计划增删用例或改标题/Covers/Difficulty，清单表同步；清单表修正亦回写计划；Phase 2 生成 spec、Phase 3 修复复跑导致状态变化时，必须回写清单表状态列。二者不一致视为交付未完成。

## Phase 2 — Generator（playwright-test-generator 代理）

按 suite 串行派发；要求**每完成一个用例立即 generator_write_test 落盘**；项目内已有 spec 助手（如 `itemSelect`/`cellByTitle`/`clickWhenSettled`/`openOwnOptions` 类函数）优先直接复制改造，没有则按 generator 代理内的模板新建；**spec 不含登录步骤，且必须从 `frontend.fixtures_session` 导入 `test` / `expect`**；**`test()` 标题逐字 = `TC-xx <docs/test.cases.md 用例名称>`**（参数化用例 `TC-xx <参数值> <第三段>`），不加括号细节——标题唯一真源是 cases.md，要补细节先改它（1.2.1）（1.0.0：整次运行一个浏览器进程、一角色一窗口；默认 `page` = 第一个角色，其他角色 `await pages('<ROLE>')`；每条用例开头 `openModule(page, 路由)`；多角色联动用例按用例步骤顺序逐个操作角色窗口，禁止跨角色 `Promise.all`；用例结尾不 close、不清理数据）。**联动 suite（形态 C：API 铺因 → UI 触发 → 双验证复查 API OR DB，任一通过即过）**生成规则见 `playwright-test-generator.md` 的 Cross-module Linkage Cases 节；`assertEither` OR 模板、`readTenantId` 解包、DB before 快照 `.catch` 退化等参考实现见插件 `references/linkage-assert-either.md`；DB 查询用 init 生成的 `db_verify.helper`（`queryRow(s)` 强制 tenant_id + deleted 过滤，凭据只从 `.env.e2e.local` 读）（项目内若已有跑绿的联动 spec 与 `_db.ts`/`_helpers.ts`，优先参照项目内的）。DB 分支独立可用性用 `E2E_SIMULATE_API_FAIL=1` 实证。

**代码检查（单次三项，不重复三轮）**：
1. `cd <e2e_root> && npx tsc --noEmit --skipLibCheck --target es2022 --module esnext --moduleResolution bundler --lib es2022,dom <test_dir>/<模块>/*.spec.ts`（在 e2e_root 下才能解析到 `@playwright/test` 类型；devDependencies 需含 `@types/node` + `typescript`——init 已生成，老工程 `npm i -D @types/node@20 typescript@^5`，否则 `Cannot find name 'process'` 满屏）
2. 对照计划逐条核对步骤与 API（特别：`update` 要排除 `update-status`；waitForResponse 必须在动作**前**注册）
3. UI 库/表格库陷阱复查 → 逐条对照本 skill 目录 `known-traps.md` + 配置里的 `traps_extra`

**停滞回退**：子代理停滞（600s 看护）→ 恢复一次（"从断点继续"）→ 再停滞 → 放弃子代理，主会话直接写 spec（已验证可行且更稳）。

## Phase 3 — Healer（playwright-test-healer 代理）

**触发条件**：
- 测试模式（生成分支）：Phase 2 Generator 写完 spec 后**自动跑全量**收集失败 → 进入 Healer 修复
- 回归模式 / 测试模式（已有 spec 分支）：跑出失败后**用户在 AskUserQuestion 里选了「修」** → 直接进入 Healer（**不**跳 Planner/Generator）；用户选「只出报告」→ **永不触发**
- 修复前把失败清单和「是否修」的答复一起写进报告，便于追溯

先实跑全量收集失败（`--reporter=line`），把失败清单 + `<e2e_root>/<test_dir>/<模块>/test-results/*/error-context.md` 磁盘路径交给 healer，并写入防停滞纪律与已知陷阱表。要求：只修定位器/等待/文案，**不得弱化断言**；修一个用例立刻单跑验证（`-g "用例名"`）。

**执行验证（配置轮次 `E2E_RUN_ROUNDS`，默认 1）**：从 `<e2e_root>/.env.e2e.local` 读取 `E2E_RUN_ROUNDS`（与 `E2E_HEADLESS` 同处；留空按 1 处理），生成或修复后按该轮次连续跑全量，每轮都必须全量绿才交付；设 3 即恢复原先三轮全量。偶发抖动（如 hover 未展开）不许靠重跑糊弄，加重试机制根治。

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
| 计划阶段只做一轮覆盖度检查就交付（没跑满探索 PRD+代码三轮） | 功能跑通以外的算得对、拦得住/不、边界空态、完整流程缺口会被漏掉（supplier-fee 首次仅 38 条即此因） |
| **跳过模式选择直接开干** | 用户要的是回归结果却跑了 Plan→Generate 浪费数分钟；或用户只要报告结果被自动修复 |
| **回归模式 / 用户选「只出报告」却进了 Phase 3** | 用户没选「修」，结果被自动修复，越权 |
| **生成或修复后不按 `E2E_RUN_ROUNDS` 跑够全量验证就交付** | 默认 1 轮全量绿是硬要求；`E2E_RUN_ROUNDS=3` 时须连续三轮全量绿 |
| **跳过 Phase 0 直接 Planner**（生成模式且 linkage.map.md 缺失、backend 可用时） | 跨模块联动永远测不到，Coverage Matrix 无 LINK 行可追溯 |
| **以「PRD 未写」为由跳过 LINK 条目** | 违反用户固化优先级规则：REQ 优先、LINK 必须补充进 Coverage Matrix |
| **环境慢窗口把连环超时当用例缺陷修** | 先探环境延迟（Pre-flight 第 7 条），环境级失败（全部超时、无断言/定位错误）择时重跑或 `--retries=2`，别乱改用例 |
| **DB 断言漏 tenant_id/deleted 过滤或手写 SQL 绕开 queryRow 类助手** | 串租户数据误判——queryRow 已强制注入 `tenant_id = ? AND deleted = 0`，禁止绕开 |
| **双验证写成 AND 语义（两个都过才过）/ DB 状态列按数字码断言** | 规则是 API OR DB **任一通过即过**（AND 会重新引入权限依赖）；DB 状态列实存枚举名（如 `'PARTIAL_WRITE_OFF'`）不是数字码 |
| **业务 spec 从 `@playwright/test` 导入 test，或用例里 `browser.newPage()` / `newContext()`** | 绕过 `fixtures/session.ts`，那条用例会新开窗口、破坏「一浏览器一角色一窗口」；一律从 session fixture 导入，切角色用 `pages('<ROLE>')` |
| **多角色联动用例把 A / B 的步骤 `Promise.all` 并行，或调换步骤顺序** | 角色之间有先后依赖（A 发布后 B 才能投），顺序错了断言必挂且不可复现；严格按用例步骤顺序逐个操作角色窗口 |
| **用例里写 afterEach / afterAll 清理数据，或开头幂等清理残留** | 用户裁决数据保留（只有删除类用例本身会删自己造的数据）；清理会误删手工测试数据；seed 带本次前缀新建前置即可 |
| **回归 / 只出报告却进了 Phase 3** | 用户没选「修」，结果被自动修复，越权；失败后必须 AskUserQuestion 问「是否修」 |
| **DB 连接串写进 config / spec / 报告，或对话里复述口令** | 凭据只允许在 `.env.e2e.local`（init 预填）；报告与对话只写 host（打码）+ 库名 |
| **只给 `test.cases.md` 不给 `test.cases.yunxiao.xlsx`（或仍生成旧 `test.cases.xlsx`）** | Markdown 表格可读性差；唯一交付 Excel 是云效模板版，旧格式已废弃；状态回写/xlsx 未同步视为交付未完成 |
| **设计文档（plan / cases / xlsx / linkage）写到模块根、报告覆盖写单文件 `test.report.md`、回归模式只打终端不留档** | 违反 1.2.0 模块目录布局：设计资产在 `<模块>/docs/`，报告在 `<模块>/reports/<yyyyMMdd-HHmm>-<test\|regress>.md` 每次新建不覆盖，回归与测试都落盘；spec 留模块根（Playwright 只认一级目录）。旧布局项目按 CHANGELOG 1.2.0 迁移段 `mv`，读不到 `docs/` 时回问而不是回退旧路径 |
| **扫描到差异（PRD 范围、凭据格式、accounts 为空、环境不可用等）不询问就继续** | 违反「扫描即询问」强制规则；测试/回归两模式都必须先 AskUserQuestion 确认，不得自行假设或静默降级 |
| **跨租户用例不确认账号与角色就执行** | 用户裁决：每次执行前必须问清本次用哪些账号、各自扮演什么角色、对应角色名/storageState；不得沿用上次分配或自行假定 |
| **导入云效的用例不符合模板格式** | 必须按云效用例导入模板的 12 列与标题/目录/负责人/前置/步骤/预期格式；标题三段式 `页面-功能-场景或预期`（无裸名词 / `+` 号合并 / 括号补充，长度不限）、目录用半角 `|`、负责人 scc、前置编号且多租户写明租户+菜单+前置场景、步骤/预期 `【n】` 一一对应 |
| **用例标题是裸名词（`项目审核`）、两步用 `+` 合并、或 spec / plan 总表标题与 cases.md 不一致（如 spec 加括号 `项目审核（UI 按钮）`）** | 标题唯一真源是 `docs/test.cases.md`：plan 总表标题列与 spec 的 `test()` 标题逐字 = `TC-xx <用例名称>`；场景细节写进第三段，不进括号；xlsx 生成后跑标题校验 |
| **重新对比 PRD 时另开「补充用例」章节 / 子表，或只更新 Coverage Matrix 不补映射表，或用户说「只补文档」就另写一份补充材料** | 违反「增量轮次」：同一份 plan / cases 原地合并——续编号追加行、变更就地改、废弃保留标 ⛔、头部轮次记录加一行、Coverage Matrix 收口、xlsx 全量重生成；完成判据 = cases 主表行数 == plan 映射表行数 == xlsx 行数，且每个编号进 Matrix |
| **重新对比 PRD 只拿新旧 PRD 互比、不拿当前代码核既有用例（或 PRD 与代码冲突时按 PRD 写）；用例「测什么」变了却还就地改、不废弃换号** | 三方对照、代码为主：新 PRD ↔ 既有用例 ↔ 当前代码，冲突以代码为准并按 R2 回问；既有用例每条都重核定位器 / 状态 / 接口。处置三选一：测什么没变 → 就地改保留编号；测什么变了 → 旧号 ⛔ 废弃 + 新号新建；功能移除 → 整组 ⛔ |
| **以「需构造数据 / 高风险改动基线 / 环境基线已满足」为由主动标 E2E-N/A、跳过需求或只测空态；造数 API 受阻后不回问就复用存量单据** | 违反「禁止主动降级」硬红线：造数受阻必须先 AskUserQuestion 回问用户裁决拆解造数路径或调整范围，不得静默降级；计划 / 用例 / spec 必须与 PRD+文档逐条严格对应 |
| **用自证断言替代 PRD 预期值（如只断 `rate>0` 再用流水自带 `rate` 反算金额），或 Healer 为修红弱化断言；模块缺至少 1 条全链路用例 + spec** | 违反「禁止断言放松 + 至少 1 条全链路用例」硬红线：断言必须写 PRD 明确预期（命中哪一档、具体金额/费率快照）；Healer 只修定位器/等待/文案；全链路用例须从业务起点串到终点，不得只用存量单据覆盖末端动作 |
| **在多 project 的 e2e 根目录裸跑 `playwright test`** | `moduleProjects()` 会同时收集所有业务模块，误跑无关项目（甚至触发受控写）；任何执行必须显式 `--project=<模块>` / 模块路径 / `-g` 限定范围 |
| **Generator / Healer 交付空壳或弱断言 spec（枚举全集 `toContain`、truthy、void 丢弃、`expect` 数 < 步骤数 − 1）** | 违反反空壳 / 断言密度自检：为全绿放宽断言会漏掉真实回归；逐条补齐真实断言后再交付 |
| **无授权 / 无白名单直接写业务库，或临时配置与造数不挂 `afterEach` / `finally` 复原** | 违反受控 DB 造数纪律：可能污染共享环境与基线；须授权闸门 + 参数化写 + 统一复原 + 前后差值断言 |
| **只读构建期 `.env` 推断目标环境行为（忽略运行时配置覆盖与环境开关分叉）** | 部署侧运行时配置可覆盖构建值，环境开关可隐藏/显示入口；以目标环境实测为准写分叉用例，差异按 R2 回问 |
**Red Flags**：跳过 Pre-flight 直接开跑 / 跳过模式选择直接进 Planner / 扫描到差异未回问就继续 / 跨租户用例未确认账号与角色就执行 / 配置文件缺失仍凭猜测继续 / 只交付 Markdown 用例清单未交付 xlsx / 云效导入用例不符合模板格式 / 用例标题非三段式或 spec、plan 标题与 cases.md 不一致 / 重新对比 PRD 另开补充章节或平行文件、三处行数对不上 / 设计文档写在模块根或报告未落 `reports/`（含回归只打终端） / 子代理停滞两次仍在恢复 / 业务 spec 从 `@playwright/test` 导入 test / 用例里出现清理数据逻辑 / 计划阶段没跑满固定三轮 或 宣布完成时拿不出满足 `E2E_RUN_ROUNDS`（默认 1）的全量绿色运行记录 / 主动把 PRD 需求标 E2E-N/A 或只测空态 / 造数受阻不回问就复用存量单据 / 用自证断言替代 PRD 预期值或 Healer 弱化断言 / 断言密度不达标（`expect` 数 < 步骤数 − 1 或存在全集 `toContain` 等空壳断言） / 模块缺至少 1 条全链路用例与 spec / 多 project 目录裸跑全量 / 无授权写库或造数与临时配置未挂 `afterEach`·`finally` 复原 / 未核对目标环境运行时配置与环境开关就写断言 —— 停下来回到对应阶段。

## 陷阱速查

组件库/表格库/令牌等已验证陷阱与修法见本目录 `known-traps.md`（通用层陷阱 +芋道系业务示例；写生成提示词时直接粘给代理）。项目专属陷阱写在配置的 `traps_extra`，一并粘给代理。
