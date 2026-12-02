# Changelog — wl-e2e

本插件遵循语义化版本：`MAJOR.MINOR.PATCH`。每个版本发布时打 tag `wl-e2e-v<version>`。

## [0.2.1] — 2026-12-02

### 新增

- **`playwright-test` MCP 前置探测**：planner / generator / healer 三个代理的 `tools:` 依赖 `mcp__playwright-test__*`
  （Playwright 自带的 test-runner MCP，`npx playwright run-test-mcp-server`），插件不内置、需用户级注册——此前
  `/wl-e2e:init` 与 skill Pre-flight 都不检查，缺 MCP 时子代理静默失去浏览器能力，生成的 spec 未经真实验证。现：
  - `/wl-e2e:init` Step 1 新增第 11 条（`claude mcp list` 探测注册与连通状态，只探测不安装）；Step 5 汇总按
    「未注册 / 已注册未连通 / 已就绪」三态给出对应动作（安装命令 / 排查提示 / 无）
  - skill Pre-flight 新增第 8 条（仅生成新模式与 Heal 模式）：会话内无 `mcp__playwright-test__*` 时先查注册状态，
    未注册或未加载一律停止并提示，**禁止降级为纯看代码生成**
  - 安装命令固定为 `claude mcp add -s user playwright-test -- npx playwright run-test-mcp-server`（走全局 `playwright`
    bin，与本机 chromium 缓存匹配；不要换成 `npx @playwright/mcp@latest`——那是浏览器自动化 MCP，没有
    `generator_*` / `planner_*` 工具；也不要 `npx playwright@latest`，会拉新版触发浏览器下载）
- marketplace.json 的 wl-e2e 描述补「依赖 playwright-test MCP（init 自动探测）」。

## [0.2.0] — 2026-12-02

来源：维运通 monorepo 试点（Vue 2.7 + element-ui 2.15 + vxe-table + qiankun 管理后台 / 芋道 Java 后端同仓，
前端锁 Node 14）。全部改动对 `e2e_root: "."` 的既有项目**行为不变**（向后兼容）。

### 新增

- **`project.e2e_root` — E2E 独立子目录布局**：E2E 可以是项目根下的一个自包含 npm 子项目（如 `e2e/`），
  自带 `package.json` / `node_modules` / `playwright.config.ts` / `.gitignore` / spec / fixture / 登录态 / 产物，
  根目录只留 `.claude/playwright-test.config.yaml`。解决 monorepo 中前端锁 Node <18 与 Playwright ≥18 无法共存、
  以及 E2E 文件污染根目录两个问题。**路径基准规则**：`test_dir` / `fixtures_auth` / `storage_state` /
  `.env.e2e.local` 一律相对 e2e_root；**所有 playwright 命令以 e2e_root 为 cwd**。默认 `.`，与 0.1.x 一致。
- **`/wl-e2e:init` 分流生成**：Step 1 新增 e2e_root 信号探测（Node 版本冲突 / monorepo / 根 .nvmrc / 既有 E2E 目录）、
  headless shell 缓存探测、本机 Node ≥18 可用性；Step 2 让用户确认布局；Step 3 子目录布局下生成独立
  `package.json`（`@playwright/test` 精确锁本机已有版本 + `pree2e` Node 守卫脚本）、`<e2e_root>/.gitignore`、
  `playwright.config.ts`（新模板）、`.env.e2e.local`、fixture 与 login spec，**不改根 package.json / 根 .gitignore**；
  Step 4 冒烟命令全部 `cd <e2e_root>`；Step 5 汇总输出目录树（入库 / ignore）与「怎么进入使用」。
- **`references/playwright-config-template.ts`（新）**：路径基准按 `__dirname`（= e2e_root）；**模块即 project**——
  `<test_dir>` 下每个含 spec 的一级目录自动成为 Playwright project，运行产物落各自 `<test_dir>/<模块>/test-results/`，
  根级 spec 归 `root` 兜底 project（兼容老布局）；storageState 条件注入；无头时 `channel: 'chromium'` 复用完整
  chromium（跳过 headless shell 下载）；`launchOptions.executablePath` 读 `E2E_CHROMIUM_EXECUTABLE`；轻量读取
  `.env.e2e.local`（`E2E_BASE_URL` / `E2E_HEADLESS`）。
- **`login.token_keys` / `login.tenant` / `login.fields.tenant` 配置项**：login spec 据此断言 storageState 含 token key；
  多租户项目配置企业名称字段与值（fixture 用 `count() > 0` 条件填写，非多租户环境自动跳过）。
- **`<PKG>` 执行前缀表**（schema / skill / 四个 agent 统一）：npm → `npm exec --`、pnpm → `pnpm exec`、yarn → `yarn`、
  bun → `bunx`；所有命令模板改为 `cd <e2e_root> && <PKG> playwright test <test_dir>/<模块>`。
- known-traps 新增「登录 / 工程环境」一节（17 条，monorepo 试点实测）：Node 14 冲突、根目录误跑、`npm exec --`、
  `pree2e` 守卫 vs `--silent`、根 `.nvmrc`、headless shell 缺失、`.env` 空串判空用 `||`、登录错误提示先到先得、
  el-button 非 submit、多租户首字段、history 路由、多标签页会话、qiankun、产物按模块落盘、`[项目名]` 语义、
  outputDir 清理、`devices` 覆盖 viewport。

### 变更

- `auth-fixture-template.ts`：路径基准改为 `__dirname`（占位符 `<e2e_root.from_fixtures>`）；凭据判空 `??` → `||`
  （骨架 `KEY=` 是空串）；租户字段条件填写；登录失败「离开 /login vs 错误提示节点」先到先得并带文案抛错
  （`ERROR_TOAST_SELECTOR` 按 ui_lib 调整）；导出 `TOKEN_KEYS`；`loadLocalEnv` 读 `<e2e_root>/.env.e2e.local`。
- `config-schema.md`：新增「路径基准与执行目录」「执行前缀 `<PKG>`」两节；字段表补 `e2e_root` / `tenant` / `token_keys`，
  标注每个路径字段的基准。
- SKILL Pre-flight 新增第 1 条「执行目录与依赖」（原 1-6 顺延为 2-7）；浏览器检查改在 e2e_root 执行并补 headless shell
  说明；跑测试 / tsc / 失败现场收集命令全部加 `cd <e2e_root>`，现场收集改用 `find <e2e_root>/<test_dir> -path
  '*/test-results/*' -name error-context.md`；Common Mistakes 新增 4 行。
- Generator 文件组织规则：spec 放 `<e2e_root>/<test_dir>/<模块>/`（与 plan / linkage 同目录），根级 spec 由 `root` project 兜底。

## [0.1.1] — 2026-10-26

### 新增

- **浏览器复用检查（防重复下载）**：skill Pre-flight 新增第 1 条三段判断——pinned chromium
  revision 已在本地则直接用；缺失但本地缓存有其他 `chromium-*` 则通过
  `E2E_CHROMIUM_EXECUTABLE` + `launchOptions.executablePath` 复用（跨 revision 实测可驱动）；
  本地一个都没有才 `playwright install chromium`（首次）。协议不匹配兜底：复用启动报
  CDP 错误时才回退下载。macOS/Linux 缓存路径自适应，`${PKG}` 按包管理器展开。
- `/wl-e2e:init`：Step 1 新增浏览器可用性探测；生成/检查的 `playwright.config.ts` 要求
  支持 `E2E_CHROMIUM_EXECUTABLE`；Step 4 冒烟前置浏览器复用检查。
- Common Mistakes 新增「不检查本地直接 playwright install」条目。

## [0.1.0] — 2026-10-26

首个版本。从 ERP 项目（Vue 3 + Element Plus + vxe-table 前端 / Java Spring Boot 后端）
E2E 实战资产去项目化改造而来：规则与实战教训逐字保留，路径/登录/环境等全部外置为
项目配置，项目专属内容条件化引用。

### 新增

- **skill `e2e-test-pipeline`**：三模式主入口（跑现有不修 / 跑现有+Heal / 生成新测试），
  Pre-flight 五项检查、四代理串行编排、三轮检查、防停滞纪律（600s 看护→恢复一次→主会话接管）、
  Common Mistakes 与 Red Flags
- **command `/wl-e2e:init`**：项目初始化（探测→确认→生成 config/.env/登录 fixture→冒烟指引；
  已有文件一律不覆盖）
- **agent `playwright-linkage-miner`**：Phase 0 联动挖掘（PRD 提 REQ + 后端 Service 挖 LINK，
  四类联动模式、双验证列、file:line 证据；无后端仓库时 REQ-only）
- **agent `playwright-test-planner`**：Phase 1 计划（per-case metadata、Coverage Matrix、
  Difficulty Summary、五禁令、MUST-RECORD）
- **agent `playwright-test-generator`**：Phase 2 生成（mockAndGoto、Login Fixture、形态 C
  跨模块联动、DB 断言 hard rules、Assertion Integrity 反绿化）
- **agent `playwright-test-healer`**：Phase 3 修复（六阶段工作流、单持久浏览器 HARD RULES、
  Scope of Modifications、No Assertion Downgrading）
- **references**：`config-defaults.yaml`（配置模板）、`config-schema.md`（字段表+三层优先级）、
  `auth-fixture-template.ts`（登录 fixture 模板，凭据走 env）、`linkage-assert-either.md`
  （联动双验证 API OR DB 参考实现）
- **内置陷阱表** `known-traps.md`：vxe-table / Element Plus / 芋道系业务接口 / 联动与韧性批次
  （含环境慢窗口、连接重置兜底）

### 已固化的核心规则（继承自实战，不得回退）

- REQ 优先、LINK 补充，两者都必须进 Coverage Matrix
- 联动双验证 API OR DB 任一通过即过（非 AND）
- 反绿化五禁令；三轮检查；MUST-RECORD 禁源码臆造
