---
description: 初始化 wl-e2e 插件的项目配置（探测项目结构 → 决定 e2e_root（项目根或独立子目录）→ 生成 .claude/playwright-test.config.yaml + package.json/playwright.config.ts/.gitignore（子目录布局）+ .env.e2e.local 骨架 + 登录 fixture → 冒烟指引）。已有文件一律不覆盖。
---

按以下步骤为当前项目做 wl-e2e 初始化。**核心原则：绝不覆盖任何已存在的文件；探测优先、拿不准就问。**

路径基准规则（全文通用，详见 `references/config-schema.md`）：`project.e2e_root` 是 E2E 子项目根；`frontend.test_dir` / `frontend.fixtures_auth` / `login.storage_state` / `.env.e2e.local` **相对 e2e_root**；所有 playwright 命令以 e2e_root 为 cwd；在项目根读写这些路径时拼 `<e2e_root>/` 前缀。下文用 `<R>` 代指 e2e_root（为 `.` 时省略前缀）。

## Step 1 — 探测（只读，不改任何东西）

依次探测并记录结果（全部用 Read/Glob/Grep/Bash 只读命令）：

1. **前端根与包管理器**：找 `package.json` → `packageManager` 字段 / lockfile（pnpm-lock.yaml → pnpm、yarn.lock → yarn、bun.lockb → bun、package-lock.json → npm）；依赖里找 UI 库（element-plus / element-ui / ant-design-vue / naive-ui…）与表格库（vxe-table…）
2. **views_root / vue_dirs**：`src/views` 是否存在，业务页面按什么域组织（列出一级子目录）
3. **E2E 现状**：`playwright.config.ts` 是否存在（根与候选 e2e_root 都看）；`tests/e2e/`（或 config 的 testDir）是否存在、下面有哪些模块目录、`fixtures/`、`.auth/`、auth spec 是否已存在；`.auth` 是否已进 .gitignore
4. **后端仓库**：config 里 `backend.repo_path` 候选——上级目录找同族后端仓库（`*/src/main/java` + `pom.xml`/`build.gradle`）；同仓 monorepo 则直接是子目录；找不到 → 留空（REQ-only 模式）
5. **登录方式**：找登录页源码（`src/views/Login.vue` / `src/views/login.vue` 或路由 `/login`）确认字段定位器（el-input 等组件库通常无 `name` 属性，按 `placeholder` / `type` 定位；`el-button` 渲染为 `<button type="button">` 不是 `type=submit`，按 class/文案定位）、有无租户/企业名称首字段、有无滑块/验证码（`Verifition`/`captcha` 类组件）、路由模式（hash / history）、成功跳转判定、token 存储的 localStorage key
6. **已有配置**：项目根 `.claude/playwright-test.config.yaml`、候选 e2e_root 下 `.env.e2e.local` 是否已存在
7. **DB 直查可行性**：后端 dev 配置文件（`application-dev.yaml` 类）里有无 jdbc 数据源；测试机能否连（不确定就标「待验证」，`db_verify.enabled` 先 false）
8. **浏览器可用性**：探 Playwright 缓存目录（`$HOME/Library/Caches/ms-playwright`，Linux `$HOME/.cache/ms-playwright`，可用 `PLAYWRIGHT_BROWSERS_PATH` 覆盖）下已有哪些 `chromium-<rev>` **和** `chromium_headless_shell-<rev>` 目录；有全局/本地 playwright 时跑 `<PKG> playwright install chromium --dry-run` 记下 pinned revision。pinned chromium 已在 → 直接用；只有完整 chromium 没有 headless shell → 模板已用 `channel: 'chromium'` 让无头走完整版，**不要下载**；一个都没有 → 提示首次跑会下载（约 150-300 MB）
9. **★ e2e_root 信号（决定布局）**，逐条记录：
   - **Node 版本冲突**：前端 `package.json` 的 `engines.node`、前端目录 `.nvmrc`、依赖里有 `node-sass@4` / `webpack@4` / `@vue/cli-service` 等 Node 14 时代依赖 → 前端锁 Node <18，而 Playwright 要求 Node ≥18，**不能共用一个 package.json** → 必须独立子目录
   - **monorepo / 根目录是编排层**：根 `package.json` 只有 scripts 没有业务依赖、或根下有多个子项目目录、或前端本身是子目录 → 推荐独立子目录，不污染根
   - **根 `.nvmrc` 指向 <18**：记下来提示用户（在根 `nvm use` 后跑 E2E 会炸）；独立子目录布局下由 `pree2e` 守卫兜底
   - **既有 E2E 目录**：已有 `e2e/` 或 `tests/e2e/` 带 package.json → 沿用
   - 以上任一命中 → 推荐 `e2e_root: e2e`（或既有目录名）；单体仓、Node ≥18、无冲突 → 推荐 `"."`
10. **本机 Node ≥18 可用性**：`node -v`；若当前 <18，记下 `~/.nvm/versions/node/` 下可用的 ≥18 版本（如 v20.x），冒烟指引里写明 `nvm use 20`
11. **playwright-test MCP（流水线前置，只探测不安装）**：planner / generator / healer 三个代理的 `tools:` 依赖 `mcp__playwright-test__*`（Playwright 自带的 test-runner MCP，插件不内置，需用户级注册）；缺了它子代理会静默失去浏览器能力，生成的 spec 没经过真实验证。探测：`claude mcp list 2>/dev/null | grep -E '^playwright-test:'`——`✔ Connected` → 记「已就绪」；`✘ Failed` → 记「已注册未连通」（核对启动命令是否为 `npx playwright run-test-mcp-server`）；无输出 → 记「未注册」。安装命令留给 Step 5 提示：`claude mcp add -s user playwright-test -- npx playwright run-test-mcp-server`（走全局 `playwright` bin，与本机 chromium 缓存匹配；**不要**换成 `npx @playwright/mcp@latest` 或 `npx playwright@latest`——前者是浏览器自动化 MCP，没有 `generator_*` / `planner_*` 工具；后者会拉新版触发浏览器下载）

## Step 2 — AskUserQuestion（拿探测结果让用户确认）

用 AskUserQuestion 把探测结果分组确认（值有疑点才问，探测明确的不问）：

1. **★ e2e_root**：探测有信号 → 推荐「独立子目录 `e2e/`（推荐）」并说明理由（Node 冲突 / monorepo），备选「项目根 `.`」；无信号 → 推荐「项目根」，备选子目录
2. **pkg_manager / ui_lib / test_dir**：探测值作为推荐项（子目录布局下 test_dir 推荐 `"."`）
3. **backend.repo_path**：探测到的候选 / 「无后端仓库（REQ-only）」
4. **db_verify.enabled**：默认 false（探测到 dev 配置且网络可达才推荐 true）
5. **登录凭据的 env 变量名**：默认 `E2E_USERNAME` / `E2E_PASSWORD`（+ 多租户项目 `E2E_TENANT`）

## Step 3 — 生成（缺什么补什么，已存在一律跳过）

对每个目标文件先检查存在性；**已存在 → 跳过并在汇总里说明「已存在，未改动」**：

1. **`.claude/playwright-test.config.yaml`**（核心产物，始终在项目根）：以插件 `references/config-defaults.yaml` 为模板，填入 Step 1/2 确认的值：`project.e2e_root`、`pkg_manager`、`ui_lib`；`frontend.*`（test_dir / fixtures_auth 相对 e2e_root）；`login.*`（含 `fields.tenant`、`token_keys`）；`backend.*`；`db_verify.*`；**`traps_extra` 写入本次探测到的项目专属陷阱**（UI 库定位器特点、路由模式、多租户、微前端、Node 版本要求等）。敏感值（`login.username`/`login.password`/`login.tenant`/`db_verify.cred_source`）一律写 `${ENV_NAME}` 引用，不写明文

2. **★ 独立子目录布局（e2e_root ≠ "."）——根目录 package.json / .gitignore 一律不动**，在 `<R>/` 下生成：
   - **`<R>/package.json`**：`name: "<project>-e2e"`、`private: true`、`engines.node: ">=18"`、`devDependencies: { "@playwright/test": "<本机已有版本，精确锁>" }`（版本取全局 `playwright --version` 或本地缓存 chromium 对应的版本，**不要盲装 latest 触发浏览器下载**），scripts：
     ```json
     "e2e:check": "node -e \"var M=+process.versions.node.split('.')[0];if(M<18){console.error('E2E 需要 Node >= 18（当前 '+process.version+'），请先 nvm use 20');process.exit(1)}\"",
     "pree2e": "npm run e2e:check",
     "e2e": "playwright test",
     "pree2e:ui": "npm run e2e:check",
     "e2e:ui": "playwright test --ui",
     "pree2e:report": "npm run e2e:check",
     "e2e:report": "playwright show-report"
     ```
     （`pree2e` 是 npm 原生钩子，Node <18 时在跑 playwright 前就给出明确中文提示并中止；不要用 `npm run x --silent && y` 链式写法，npm 6 的 `--silent` 会连错误信息一起吞掉）
   - **`<R>/.gitignore`**：`node_modules/`、`.env.e2e.local`、`.auth/`、`test-results/`、`playwright-report/`（让子目录完全自治，不改根 .gitignore）
   - **`<R>/playwright.config.ts`**：按插件 `references/playwright-config-template.ts` 生成，替换 `<test_dir>`（填 config 值）、`<login.storage_state>`、`<base_url>`（取 `login.url` 的 origin）
   - **`<R>/.env.e2e.local`**：骨架（`E2E_TENANT=`、`E2E_USERNAME=`、`E2E_PASSWORD=` 等，值为空；注释列出可选覆盖 `E2E_BASE_URL` / `E2E_LOGIN_URL` / `E2E_HEADLESS` / `E2E_CHROMIUM_EXECUTABLE` / `E2E_DB_DSN`），提示用户自行填真实值
   - **登录 fixture 与 spec**：若 `frontend.fixtures_auth` 为空且无现成 auth spec → 按插件 `references/auth-fixture-template.ts` 生成 `<R>/<test_dir>/fixtures/auth.ts`（占位符替换为 config 值；`<e2e_root.from_fixtures>` 填 fixtures 目录到 e2e_root 的相对路径，test_dir 为 `.` 时是 `..`、`tests/e2e` 时是 `../..`；错误提示节点按 ui_lib 调整；滑块/验证码段留骨架并注明「参照项目内已有实现补全」）+ `<R>/<test_dir>/auth/login.spec.ts`（文件内 `test.use({ storageState: { cookies: [], origins: [] } })` 强制干净会话 → 调 `login(page)` → 断言 URL pathname 离开 /login → `login.token_keys` 非空时断言 storageState 文件的 localStorage 含这些 key）
   - 写完 config 后回填 `frontend.fixtures_auth: <test_dir>/fixtures/auth.ts`
   - 然后 **`cd <R> && npm install --no-audit --no-fund`**（只装 npm 包；浏览器按 Step 1 第 8 条判断，不装）；用 `--list` 验证 spec 可编译：`cd <R> && npm exec -- playwright test --list`

3. **项目根布局（e2e_root = "."）**：`.env.e2e.local` 在根；`.gitignore` 追加缺失项（`.env.e2e.local`、`<test_dir>/.auth/`、`test-results/`、`playwright-report/`）；`@playwright/test` 加到根 package.json devDependencies（锁版本）；`playwright.config.ts` 同一模板生成到根；fixture / login spec 同上，`<e2e_root.from_fixtures>` 按 test_dir 深度填

## Step 4 — 冒烟指引（生成完给用户可复制的命令清单）

先做浏览器复用检查（pinned revision 已在本地则直接跑；缺失但有其他本地 chromium 则先 `export E2E_CHROMIUM_EXECUTABLE=<该版本可执行文件路径>` 再跑，详见 skill Pre-flight 第 2 条；本地一个都没有才 `<PKG> playwright install chromium`）。**所有命令在 e2e_root 下执行**（`<R>` 为 `.` 时省略 `cd`）：

```bash
cd <R>
export PATH="$HOME/.nvm/versions/node/v20.x.x/bin:$PATH"   # 仅当前 Node <18 时需要

# 1. 填凭据
vim .env.e2e.local

# 2. 首次登录落盘（生成 storage_state）——人类入口
npm run e2e -- auth --reporter=line
# 等价的 agent 写法（npm 必须带 --，否则 --reporter 会被 npm 吞掉）
npm exec -- playwright test auth --reporter=line

# 3. 最小冒烟 = 上一步本身；跑业务模块
npm run e2e -- <模块>
npm run e2e:report        # HTML 报告在 <R>/playwright-report/
```

登录 spec 若挂：按插件 `known-traps.md`「登录 / 工程环境」两节排查（storageState / 登录弹回 / 滑块 / 租户缺失 / Node 版本 / 在根目录跑）；仍不通则把失败现场（`<R>/<test_dir>/auth/test-results/*/error-context.md`）反馈给助手修 fixture，**不要手改 config 之外的插件文件**。

## Step 5 — 汇总报告

输出初始化汇总：
- **目录树**：列出本次生成的全部文件及其入库状态（入库 vs 已 ignore），标明根目录留下了什么（独立子目录布局下应只有 `.claude/playwright-test.config.yaml`）
- **怎么进入使用**：`cd <R>` → `npm run e2e -- <模块>`；agent 命令形态 `cd <R> && <PKG> playwright test <test_dir>/<模块>`；Node ≥18 要求与 `pree2e` 守卫
- **运行产物位置**：`<R>/<test_dir>/<模块>/test-results/`（按模块落盘）、`<R>/playwright-report/`；Playwright 每次运行开始会清空各 project 的 test-results
- 跳过了哪些（已存在）、用户还需做什么（填凭据 / 跑冒烟 / 补滑块实现 / 删掉与 e2e 冲突的根 `.nvmrc`）；**playwright-test MCP 状态**按 Step 1 第 11 条三态给动作：未注册 → 贴安装命令 `claude mcp add -s user playwright-test -- npx playwright run-test-mcp-server`，装完重启 Claude Code；已注册未连通 → 贴 `claude mcp list` 的报错，核对启动命令是否为 `npx playwright run-test-mcp-server`、`npx --no-install playwright --version` 能否在全局找到；已就绪 → 一句「MCP 已就绪」
- config 三层优先级一句话（会话内覆盖 > 项目 config > 插件默认）；提醒后续调路径直接编辑 `.claude/playwright-test.config.yaml`，无需重新 init
