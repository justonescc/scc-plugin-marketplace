---
description: 初始化 wl-e2e 插件的项目配置（探测项目结构与本机环境 → 决定 e2e_root（项目根或独立子目录）→ 生成 .claude/playwright-test.config.yaml + package.json/playwright.config.ts/.gitignore/.nvmrc/tsconfig.json/.mcp.json（子目录布局）+ .env.e2e.local 骨架 + 登录 fixture → 安装依赖并验证 → 冒烟指引）。已有文件一律不覆盖；全新电脑（无 Node ≥18 / 无 playwright / 无浏览器 / 无 MCP）每一步都有兜底。
---

按以下步骤为当前项目做 wl-e2e 初始化。**核心原则：绝不覆盖任何已存在的文件；探测优先、拿不准就问；缺什么就给什么，不让用户自己猜。**

路径基准规则（全文通用，详见 `references/config-schema.md`）：`project.e2e_root` 是 E2E 子项目根；`frontend.test_dir` / `frontend.fixtures_auth` / `login.storage_state` / `.env.e2e.local` **相对 e2e_root**；所有 playwright 命令以 e2e_root 为 cwd；在项目根读写这些路径时拼 `<e2e_root>/` 前缀。下文用 `<R>` 代指 e2e_root（为 `.` 时省略前缀）。

## Step 1 — 探测（只读，不改任何东西）

依次探测并记录结果（全部用 Read/Glob/Grep/Bash 只读命令）。**A 组每条都要落一个明确结论**，Step 3 / Step 5 直接引用；探不到就按括号里的兜底记，不要留空。

### A. 本机环境（先探，决定后面能不能继续）

1. **Node ≥18**：`node -v`。
   - 当前 shell ≥18 → 记「可用」
   - 当前 <18 → `ls ~/.nvm/versions/node/ 2>/dev/null` 找 ≥18 的版本，记下路径 `~/.nvm/versions/node/vX`（Step 3 所有命令前缀 `export PATH="$HOME/.nvm/versions/node/vX/bin:$PATH"`）
   - 有 nvm 但没有 ≥18 → 记「需 `nvm install 20`」；没有 nvm（无 `~/.nvm` 且 `command -v nvm` 为空）→ 记「需 `brew install node@20`」
   - **绝不在 <18 下跑 playwright**：只报 `firstError ??=` 语法错误看不出原因，`pree2e` 守卫也不覆盖 `npm exec` / `npx`。探不到任何 ≥18 → Step 3 开头停止并贴安装命令，装完重跑 init（已生成文件不覆盖，可放心重跑）

2. **`@playwright/test` 版本来源 `<PW_VER>`**（精确锁版本，三级兜底）：
   - ① 有全局 playwright（`command -v playwright && playwright --version`）→ 用它的版本：user 级 MCP 走 `npx playwright` 用的就是这份，浏览器 revision 天然一致
   - ② 无全局、但本地有 chromium 缓存想复用 → 用 `npx -y playwright@<候选版本> install chromium --dry-run | grep -oE 'chromium v[0-9]+'` 核对 revision 是否与本地目录一致（已知映射：chromium-1223 ↔ 1.60.0）
   - ③ 都没有 → `npm view @playwright/test version` 取 latest（全新机器反正要下载浏览器，不存在「触发下载」的问题）
   - 原则：**有①/②可用时不要盲装 latest 触发浏览器下载**；③是兜底不是首选

3. **浏览器缓存**：探 `PLAYWRIGHT_BROWSERS_PATH` → mac `$HOME/Library/Caches/ms-playwright` → Linux `$HOME/.cache/ms-playwright` → Windows `%USERPROFILE%\AppData\Local\ms-playwright`，记下已有哪些 `chromium-<rev>` **和** `chromium_headless_shell-<rev>`；有 `<PW_VER>` 后 `npx -y playwright@<PW_VER> install chromium --dry-run` 记下 pinned revision（该命令同时列出 ffmpeg，**ffmpeg 缺失不影响启动，已实测，无需处理**）。四分支：pinned chromium 已在 → 直接用；只有完整 chromium 没有 headless shell → 模板已用 `channel: 'chromium'` 让无头走完整版，**不要下载**；只有 headless shell → 完整版要下载（默认有头模式需要）；一个都没有 → 提示首次跑会下载（约 150-300 MB），**国内网络先给镜像** `export PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright`（只在下载那一步需要）

4. **playwright-test MCP**（流水线前置，只探测不安装；**注册 ≠ 可用**）：
   - 注册状态：`claude mcp list 2>/dev/null | grep -E '^playwright-test:'`——`✔ Connected` / `✘ Failed` / 无输出；`claude` 不在 Bash 的 PATH 时回退读 `~/.claude.json` 的 `mcpServers.playwright-test`（user 级）与项目根 `.mcp.json` 的 `mcpServers.playwright-test`（项目级）
   - 注册形态：user 级 `npx playwright run-test-mcp-server` / 项目级 / 未注册，记下来
   - **可用性不在这一步判定**：user 级注册的 cwd 是项目根，在独立子目录布局下 `test_list` / `test_run` 必然不可用（原因见 Step 3 第 2 条），统一等 Step 3 装完依赖后在 e2e_root 下实测，Step 5 据此给动作

### B. 项目结构

5. **前端根与包管理器**：找 `package.json`——**多个候选（monorepo 多前端）时列出含 `src/views` 的那些，Step 2 让用户选 `frontend.root`，不要自己挑**；选中后看 `packageManager` 字段 / lockfile（pnpm-lock.yaml → pnpm、yarn.lock → yarn、bun.lockb → bun、package-lock.json → npm）；依赖里找 UI 库（element-plus / element-ui / ant-design-vue / naive-ui…）与表格库（vxe-table…）
6. **views_root / vue_dirs**：`src/views` 是否存在，业务页面按什么域组织（列出一级子目录）
7. **E2E 现状与已有产物达标检查**：`playwright.config.ts` 是否存在（根与候选 e2e_root 都看）；`tests/e2e/`（或 config 的 testDir）是否存在、下面有哪些模块目录、`fixtures/`、`.auth/`、auth spec 是否已存在；`.auth` 是否已进 .gitignore。**已有产物逐项标记达标 / 不达标**：`package.json` 的 devDependencies 有没有 `@playwright/test`、`@types/node`、`typescript`；`playwright.config.ts` 有没有 `E2E_CHROMIUM_EXECUTABLE` 与 `moduleProjects`；`tsconfig.json` 有没有。不达标的 Step 3 跳过时不装作没事，汇总里给补丁
8. **后端仓库**：config 里 `backend.repo_path` 候选——上级目录找同族后端仓库（`*/src/main/java` + `pom.xml`/`build.gradle`）；同仓 monorepo 则直接是子目录；找不到 → 留空（REQ-only 模式）
9. **登录方式**：找登录页源码（`src/views/Login.vue` / `src/views/login.vue` 或路由 `/login`）确认字段定位器（el-input 等组件库通常无 `name` 属性，按 `placeholder` / `type` 定位；`el-button` 渲染为 `<button type="button">` 不是 `type=submit`，按 class/文案定位）、有无租户/企业名称首字段、有无滑块/验证码（`Verifition`/`captcha` 类组件）、路由模式（hash / history）、成功跳转判定、token 存储的 localStorage key。**SSO 探测**：grep `VUE_APP_SSO` / `SSO` / 跳转到外部登录域（`location.href =` 指向非本站 origin）——SSO 开启的环境登录页不在本仓库（如统一登录门户），fixture 完全不同，Step 2 必须问目标环境
10. **已有配置**：项目根 `.claude/playwright-test.config.yaml`、候选 e2e_root 下 `.env.e2e.local`、项目根 `.mcp.json` 是否已存在
11. **DB 直查可行性**：后端 dev 配置文件（`application-dev.yaml` 类）里有无 jdbc 数据源；测试机能否连（不确定就标「待验证」，`db_verify.enabled` 先 false）
12. **被测环境与登录 URL**：`login.url` 候选从 `vue.config.js` / `vite.config.*` 的 `devServer.port` 推（推不出 → Step 2 问）；`curl -sI -m 3 <url>` 探活，通 → 记「可达」，不通 → 记「冒烟前需先起环境」
13. **★ e2e_root 信号（决定布局）**，逐条记录：
    - **Node 版本冲突**：前端 `package.json` 的 `engines.node`、前端目录 `.nvmrc`、依赖里有 `node-sass@4` / `webpack@4` / `@vue/cli-service` 等 Node 14 时代依赖 → 前端锁 Node <18，而 Playwright 要求 Node ≥18，**不能共用一个 package.json** → 必须独立子目录
    - **monorepo / 根目录是编排层**：根 `package.json` 只有 scripts 没有业务依赖、或根下有多个子项目目录、或前端本身是子目录 → 推荐独立子目录，不污染根
    - **根 `.nvmrc` 指向 <18**：记下来提示用户（在根 `nvm use` 后跑 E2E 会炸）；独立子目录布局下由 `pree2e` 守卫 + `<R>/.nvmrc` 兜底
    - **既有 E2E 目录**：已有 `e2e/` 或 `tests/e2e/` 带 package.json → 沿用
    - 以上任一命中 → 推荐 `e2e_root: e2e`（或既有目录名）；单体仓、Node ≥18、无冲突 → 推荐 `"."`

## Step 2 — AskUserQuestion（单次最多 4 题，探测明确的不问）

**第一批（布局与目标，最多 4 题）**：
1. **★ e2e_root**：探测有信号 → 推荐「独立子目录 `e2e/`（推荐）」并说明理由（Node 冲突 / monorepo），备选「项目根 `.`」；无信号 → 推荐「项目根」，备选子目录
2. **frontend.root / pkg_manager / ui_lib / test_dir**：多前端时让用户选 frontend.root；探测值作为推荐项；子目录布局下 test_dir 推荐 `"."`，**pkg_manager 固定 npm 不问**（init 生成的就是 npm 工程：scripts / `pree2e` / `npm install`；前端用 pnpm / yarn 不影响 e2e 子目录）
3. **backend.repo_path**：探测到的候选 / 「无后端仓库（REQ-only）」
4. **目标环境与登录地址**：`login.url` + `health_check.url`（探测值作推荐）；SSO 项目追加「本地 dev（账号密码直登）/ SIT-SSO（fixture 需另写，init 只出骨架）」

**第二批（仅值有疑点时才问，同样最多 4 题）**：
5. **db_verify.enabled**：默认 false（探测到 dev 配置且网络可达才推荐 true）
6. **登录凭据的 env 变量名**：默认 `E2E_USERNAME` / `E2E_PASSWORD`（+ 多租户项目 `E2E_TENANT`），几乎不用问

## Step 3 — 生成（缺什么补什么，已存在一律跳过；安装与验证无条件执行）

**执行环境（先于一切命令）**：所有 Bash 命令前缀 Step 1 A1 探到的 Node ≥18（`export PATH="$HOME/.nvm/versions/node/vX/bin:$PATH"`；当前 shell 已 ≥18 则省略）。探不到任何 ≥18 → **到此停止**，贴安装命令（`nvm install 20` 或 `brew install node@20`），告诉用户装完重跑 `/wl-e2e:init`。

**已存在文件的处理**：跳过并在汇总里说明「已存在，未改动」；Step 1 B7 标记「不达标」的在汇总里给出具体补丁（缺 `@playwright/test` / `@types/node` / `typescript` → `cd <R> && npm i -D @playwright/test@<PW_VER> @types/node@<Node 主版本> typescript`；旧 config 缺 `E2E_CHROMIUM_EXECUTABLE` / `moduleProjects` → 建议备份后按模板重生成，不要静默沿用）。

1. **`.claude/playwright-test.config.yaml`**（核心产物，始终在项目根）：以插件 `references/config-defaults.yaml` 为模板，填入 Step 1/2 确认的值：`project.e2e_root`、`pkg_manager`（子目录布局固定 npm）、`ui_lib`；`frontend.*`（root / test_dir / fixtures_auth，后两者相对 e2e_root）；`login.*`（含 `fields.tenant`、`token_keys`）；`backend.*`；`db_verify.*`；`health_check.url`；**`traps_extra` 写入本次探测到的项目专属陷阱**（UI 库定位器特点、路由模式、多租户、微前端、SSO、Node 版本要求、执行位置、MCP 布局等）。敏感值（`login.username`/`login.password`/`login.tenant`/`db_verify.cred_source`）一律写 `${ENV_NAME}` 引用，不写明文

2. **★ 独立子目录布局（e2e_root ≠ "."）——根目录 package.json / .gitignore 一律不动**，在 `<R>/` 下生成：
   - **`<R>/package.json`**：`name: "<project>-e2e"`、`private: true`、`engines.node: ">=18"`、`devDependencies: { "@playwright/test": "<PW_VER>", "@types/node": "<Node 主版本>.x", "typescript": "^5" }`（`@playwright/test` 按 Step 1 A2 精确锁；`@types/node` + `typescript` 是流水线 `tsc` 校验的必需项——fixture 用到 `process` / `__dirname` / `node:fs`，缺了必报 `Cannot find name 'process'`，且 `npx tsc` 会去下载），scripts：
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
   - **`<R>/.nvmrc`**：`20`——进 e2e 目录 `nvm use` 即切到 ≥18，不动根目录 `.nvmrc`
   - **`<R>/.gitignore`**：`node_modules/`、`.env.e2e.local`、`.auth/`、`test-results/`、`playwright-report/`（让子目录完全自治，不改根 .gitignore）
   - **`<R>/tsconfig.json`**（无则生成）：
     ```json
     { "compilerOptions": { "target": "es2022", "module": "esnext", "moduleResolution": "bundler", "lib": ["es2022", "dom"],
         "types": ["node"], "strict": false, "esModuleInterop": true, "skipLibCheck": true, "noEmit": true },
       "include": ["playwright.config.ts", "**/*.ts"], "exclude": ["node_modules", "**/test-results", "playwright-report"] }
     ```
     （编辑器类型提示 + `npx tsc --noEmit` 直接可用；参数与流水线「代码三轮检查」的 tsc 命令一致、非 strict，避免代理生成的 spec 满屏红）
   - **`<R>/playwright.config.ts`**：按插件 `references/playwright-config-template.ts` 生成，替换 `<test_dir>`（填 config 值）、`<login.storage_state>`、`<base_url>`（取 `login.url` 的 origin）
   - **`<R>/.env.e2e.local`**：按插件 `references/env-local-template.env` 生成（占位符：`<base_url>` / `<login.url>` / `<pw_ver>` / `<rev>` / `<browser.note>` / `<login.fields.order>` / `<tenant.note>`；非多租户项目删掉 `E2E_TENANT=` 行；值留空，提示用户自行填写）
   - **登录 fixture 与 spec**：`frontend.fixtures_auth` 为空且无现成 auth spec → fixture 按插件 `references/auth-fixture-template.ts` 生成 `<R>/<test_dir>/fixtures/auth.ts`（占位符替换为 config 值；`<e2e_root.from_fixtures>` 填 fixtures 目录到 e2e_root 的相对路径，test_dir 为 `.` 时是 `..`、`tests/e2e` 时是 `../..`；错误提示节点按 ui_lib 调整；滑块/验证码段留骨架并注明「参照项目内已有实现补全」）；login spec 按插件 `references/login-spec-template.ts` 生成 `<R>/<test_dir>/auth/login.spec.ts`（`<fixtures.auth.import>` 填 auth 目录到 fixtures 的相对导入，test_dir 为 `.` 时是 `../fixtures/auth`、`tests/e2e` 时是 `../fixtures/auth`）
   - 写完 config 后回填 `frontend.fixtures_auth: <test_dir>/fixtures/auth.ts`
   - **★ `<项目根>/.mcp.json`（项目级，入库；已有则跳过）**——让 MCP 用 e2e 本地 playwright + 本目录 config：
     ```json
     {
       "mcpServers": {
         "playwright-test": {
           "command": "node",
           "args": ["<R>/node_modules/@playwright/test/cli.js", "run-test-mcp-server", "--config", "<R>/playwright.config.ts"]
         }
       }
     }
     ```
     为什么必须这样：MCP 进程的 cwd 是项目根。user 级 `npx playwright run-test-mcp-server` 在根找不到 config：代理的 `browser_*` 必须先 `*_setup_page`（依赖 config 的 project / testDir），没有 config 整条浏览器链路不可用（实测 `browser_navigate` 报 `Must setup test`）；`test_list` / `test_run` 还会把整个仓库其它 `*.spec.ts`（vitest 等）全扫进来报错，且 e2e 本地 `@playwright/test` 与全局 loader 是两份实例，报 `did not expect test.use() to be called here`，**实测 0 tests；加 `--config` 也不行**。唯一可用形态是用 e2e 本地 cli（实测可列出测试）。服务器名必须叫 `playwright-test`（代理的 `tools:` 按 `mcp__playwright-test__*` 引用）；项目级优先于同名 user 级；首次打开 Claude Code 会请求批准该项目 MCP
   - **安装与验证（无条件执行，不管上面文件是否本次生成）**：
     ```bash
     cd <R> && npm install --no-audit --no-fund     # 慢/失败可加 --registry=https://registry.npmmirror.com
     cd <R> && npm exec -- playwright test --list   # 必须列出 auth/login.spec.ts；0 tests 或报错即失败，带现场回到本步排查
     ```
     浏览器按 Step 1 A3 判断，不在这里装。`--list` 验证的是「依赖装好、config 与 spec 可编译」，不跑浏览器

3. **项目根布局（e2e_root = "."）**：`.env.e2e.local` 同模板在根；`.gitignore` 追加缺失项（`.env.e2e.local`、`<test_dir>/.auth/`、`test-results/`、`playwright-report/`）；根 package.json devDependencies **只补缺的**：`@playwright/test@<PW_VER>` 锁版本新增；`@types/node` / `typescript` **已存在则不动**（版本以项目为准，别把前端自己的 TS 升级了），缺失才加（`@types/node@<Node 主版本>`、`typescript@^5`）；`playwright.config.ts` 同一模板生成到根；`tsconfig.json` 无则按上面生成（已有则不动）；fixture / login spec 同模板，`<e2e_root.from_fixtures>` 按 test_dir 深度填；**MCP**：user 级 `npx playwright run-test-mcp-server` 即适用（cwd = 项目根有 config），不需要 `.mcp.json`；同样无条件 `npm install` + `--list` 验证

## Step 4 — 冒烟指引（生成完给用户可复制的命令清单）

**前置三项**（任一不满足先解决，别急着跑）：① Node ≥18（`cd <R> && nvm use` 或 Step 3 的 PATH 前缀）；② 被测环境可达（`curl -sI <health_check.url>` 不通 → 先起前端 dev server / 后端，或在 `.env.e2e.local` 用 `E2E_BASE_URL` / `E2E_LOGIN_URL` 指向已起的环境）；③ 浏览器（pinned revision 已在则直接跑；缺失但有其他本地 chromium 则先 `export E2E_CHROMIUM_EXECUTABLE=<可执行文件路径>`；本地一个都没有才 `npm exec -- playwright install chromium`，国内先 `export PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright`；详见 skill Pre-flight 第 2 条）。

**所有命令在 e2e_root 下执行**（`<R>` 为 `.` 时省略 `cd`）：

```bash
cd <R>
export PATH="$HOME/.nvm/versions/node/vX/bin:$PATH"   # 仅当前 Node <18 时需要

# 1. 填凭据
vim .env.e2e.local

# 2. 首次登录落盘（生成 storage_state）——人类入口，同时就是冒烟
npm run e2e -- auth --reporter=line
# 等价的 agent 写法（npm 必须带 --，否则 --reporter 会被 npm 吞掉）
npm exec -- playwright test auth --reporter=line

# 3. 跑业务模块
npm run e2e -- <模块>
npm run e2e:report        # HTML 报告在 <R>/playwright-report/
```

登录 spec 若挂：先看是不是环境没起（`ERR_CONNECTION_REFUSED` → 前置②）或凭据为空（fixture 抛「缺少 E2E_X」），再按插件 `known-traps.md`「登录 / 工程环境」两节排查（storageState / 登录弹回 / 滑块 / 租户缺失 / Node 版本 / 在根目录跑）；仍不通则把失败现场（`<R>/<test_dir>/auth/test-results/*/error-context.md`）反馈给助手修 fixture，**不要手改 config 之外的插件文件**。

## Step 5 — 汇总报告

- **目录树**：列出本次生成的全部文件及其入库状态（入库 vs 已 ignore），标明根目录留下了什么（独立子目录布局下应只有 `.claude/playwright-test.config.yaml` 与 `.mcp.json`）
- **怎么进入使用**：`cd <R>` → `npm run e2e -- <模块>`；agent 命令形态 `cd <R> && <PKG> playwright test <test_dir>/<模块>`；Node ≥18 要求与 `pree2e` 守卫
- **运行产物位置**：`<R>/<test_dir>/<模块>/test-results/`（按模块落盘）、`<R>/playwright-report/`；Playwright 每次运行开始会清空各 project 的 test-results
- **跳过了哪些（已存在）/ 不达标项与补丁**（按 Step 3 开头的规则逐条列）
- **★ MCP 状态按 Step 3 实测给动作**（不是看 `claude mcp list` 的 Connected）：
  - 独立子目录布局：已生成项目级 `.mcp.json` 且 `test_list` 能列出测试 → 「重启 Claude Code，批准项目 MCP 后即可用」（user 级同名注册会被项目级覆盖，无需删除）；`test_list` 失败 → 贴失败输出，核对 `.mcp.json` 的 args 是否为本地 cli + `--config`、`<R>/node_modules/@playwright/test/cli.js` 是否存在
  - 项目根布局 + 已注册 Connected → 「MCP 已就绪」；已注册未连通 → 贴 `claude mcp list` 的报错，核对启动命令是否为 `npx playwright run-test-mcp-server`、`npx --no-install playwright --version` 能否在全局找到；未注册 → 贴 `claude mcp add -s user playwright-test -- npx playwright run-test-mcp-server`（**不要**换成 `npx @playwright/mcp@latest`——没有 `generator_*` / `planner_*` 工具；也不要 `npx playwright@latest`——会拉新版触发浏览器下载），装完重启 Claude Code
- **新机器剩余手动步骤**（按本次探测逐条列，没有的不列）：装 Node 20（若 Step 3 停在此处）/ `npm i -g playwright@<PW_VER>`（可选，让 user 级 MCP 与项目同版，不装浏览器）/ 下载浏览器（含镜像命令）/ 填凭据 / 起被测环境 / 跑冒烟 / 补滑块或 SSO fixture / 重启 Claude Code 批准 MCP / 删掉与 e2e 冲突的根 `.nvmrc`
- config 三层优先级一句话（会话内覆盖 > 项目 config > 插件默认）；提醒后续调路径直接编辑 `.claude/playwright-test.config.yaml`，无需重新 init
