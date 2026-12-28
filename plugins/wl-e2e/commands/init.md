---
description: 初始化 wl-e2e 插件的项目配置（探测项目结构与本机环境 → 决定 e2e_root（项目根或独立子目录）→ 在 e2e_root 生成 .claude/playwright-test.config.yaml + package.json/playwright.config.ts/.gitignore/.nvmrc/tsconfig.json/.mcp.json + .env.e2e.local 骨架 + 登录 fixture + README.md（目录说明书）→ 安装依赖并验证 → 冒烟指引）。已有文件一律不覆盖；全新电脑（无 Node ≥18 / 无 playwright / 无浏览器 / 无 MCP）每一步都有兜底。
---

按以下步骤为当前项目做 wl-e2e 初始化。**核心原则：绝不覆盖任何已存在的文件；探测优先、拿不准就问；缺什么就给什么，不让用户自己猜。**

路径基准规则（全文通用，详见 `references/config-schema.md`）：`project.e2e_root` 是 E2E 子项目根；`frontend.test_dir` / `frontend.fixtures_auth` / `login.storage_state` / `.env.e2e.local` **相对 e2e_root**；所有 playwright 命令以 e2e_root 为 cwd；`.mcp.json`（MCP 注册）与 `.claude/playwright-test.config.yaml`（项目配置）**都落在 e2e_root**，args 路径相对 e2e_root，**Claude Code 从 e2e_root 启动**（MCP 子进程的 cwd 就是会话启动目录）；config 内所有相对路径以 **config 所在目录**为基准——子目录布局下 `e2e_root` 填 `.`，`frontend.root` / `views_root` 相对 `<R>` 写成 `../<前端>`；在项目根读写这些路径时拼 `<e2e_root>/` 前缀。下文用 `<R>` 代指 e2e_root（为 `.` 时省略前缀）。

## Step 1 — 探测（只读，不改任何东西）

依次探测并记录结果（全部用 Read/Glob/Grep/Bash 只读命令）。**A 组每条都要落一个明确结论**，Step 3 / Step 5 直接引用；探不到就按括号里的兜底记，不要留空。

### A. 本机环境（先探，决定后面能不能继续）

1. **Node ≥18**：`node -v`。
   - 当前 shell ≥18 → 记「可用」
   - 当前 <18 → `ls ~/.nvm/versions/node/ 2>/dev/null` 找 ≥18 的版本，记下路径 `~/.nvm/versions/node/vX`（Step 3 所有命令前缀 `export PATH="$HOME/.nvm/versions/node/vX/bin:$PATH"`）
   - 有 nvm 但没有 ≥18 → 记「需 `nvm install 20`」；没有 nvm（无 `~/.nvm` 且 `command -v nvm` 为空）→ 记「需 `brew install node@20`」
   - **绝不在 <18 下跑 playwright**：只报 `firstError ??=` 语法错误看不出原因，`pree2e` 守卫也不覆盖 `npm exec` / `npx`。探不到任何 ≥18 → Step 3 开头停止并贴安装命令，装完重跑 init（已生成文件不覆盖，可放心重跑）

2. **`@playwright/test` 版本来源 `<PW_VER>`**（精确锁版本，三级兜底）：
   - ① 有全局 playwright（`command -v playwright && playwright --version`）→ 用它的版本（仅作版本来源，全局 playwright 不是必需项——MCP 默认项目级，用 e2e 本地 playwright 启动）
   - ② 无全局、但本地有 chromium 缓存想复用 → 用 `npx -y playwright@<候选版本> install chromium --dry-run | grep -oE 'chromium v[0-9]+'` 核对 revision 是否与本地目录一致（已知映射：chromium-1223 ↔ 1.60.0）
   - ③ 都没有 → `npm view @playwright/test version` 取 latest（全新机器反正要下载浏览器，不存在「触发下载」的问题）
   - 原则：**有①/②可用时不要盲装 latest 触发浏览器下载**；③是兜底不是首选

3. **浏览器缓存**：探 `PLAYWRIGHT_BROWSERS_PATH` → mac `$HOME/Library/Caches/ms-playwright` → Linux `$HOME/.cache/ms-playwright` → Windows `%USERPROFILE%\AppData\Local\ms-playwright`，记下已有哪些 `chromium-<rev>` **和** `chromium_headless_shell-<rev>`；有 `<PW_VER>` 后 `npx -y playwright@<PW_VER> install chromium --dry-run` 记下 pinned revision（该命令同时列出 ffmpeg，**ffmpeg 缺失不影响启动，已实测，无需处理**）。四分支：pinned chromium 已在 → 直接用；只有完整 chromium 没有 headless shell → 模板已用 `channel: 'chromium'` 让无头走完整版，**不要下载**；只有 headless shell → 完整版要下载（默认有头模式需要）；一个都没有 → 提示首次跑会下载（约 150-300 MB），**国内网络先给镜像** `export PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright`（只在下载那一步需要）

4. **playwright-test MCP**（流水线前置；**本插件一律项目级注册**，由 Step 3 在 e2e_root 生成 `<R>/.mcp.json`，两种布局内容一样；只探测不安装，**注册 ≠ 可用**）：
   - `<R>/.mcp.json` 是否已有 `mcpServers.playwright-test`，形态是否为本地 cli + `--config` 且 args 路径相对 e2e_root（`node_modules/@playwright/test/cli.js`，不带 `<R>/` 前缀；不是 → 记「已有但不达标」）。子目录布局下再看 git 根是否残留旧版 `.mcp.json`（args 带子目录前缀如 `e2e/node_modules/...`）→ 记「需迁移」，Step 3 处理
   - `~/.claude.json` 的 `mcpServers.playwright-test` 是否存在同名 user 级注册（有 → 记下来，Step 5 建议删除，不要留两份）；`claude mcp list` 只作辅助（`claude` 不在 Bash 的 PATH 时跳过，不影响结论）
   - **可用性不在这一步判定**：统一等 Step 3 装完依赖后在 e2e_root 下实测，Step 5 据此给动作

### B. 项目结构

5. **前端根与包管理器**：找 `package.json`——**多个候选（monorepo 多前端）时列出含 `src/views` 的那些，Step 2 让用户选 `frontend.root`，不要自己挑**；选中后看 `packageManager` 字段 / lockfile（pnpm-lock.yaml → pnpm、yarn.lock → yarn、bun.lockb → bun、package-lock.json → npm）；依赖里找 UI 库（element-plus / element-ui / ant-design-vue / naive-ui…）与表格库（vxe-table…）
6. **views_root / vue_dirs**：`src/views` 是否存在，业务页面按什么域组织（列出一级子目录）
7. **E2E 现状与已有产物达标检查**：`playwright.config.ts` 是否存在（根与候选 e2e_root 都看）；`tests/e2e/`（或 config 的 testDir）是否存在、下面有哪些模块目录、`fixtures/`、`.auth/`、auth spec 是否已存在；`.auth` 是否已进 .gitignore。**已有产物逐项标记达标 / 不达标**：`package.json` 的 devDependencies 有没有 `@playwright/test`、`@types/node`、`typescript`；`playwright.config.ts` 有没有 `E2E_CHROMIUM_EXECUTABLE` 与 `moduleProjects`；`tsconfig.json` 有没有。不达标的 Step 3 跳过时不装作没事，汇总里给补丁
8. **后端仓库**：config 里 `backend.repo_path` 候选——上级目录找同族后端仓库（`*/src/main/java` + `pom.xml`/`build.gradle`）；同仓 monorepo 则直接是子目录；找不到 → 留空（REQ-only 模式）。**探到后记下的是项目根相对路径，`backend.repo_path` 要的是相对 `frontend.root` 的**（schema 约定）：Step 2 选定 frontend.root 后换算——`node -e "console.log(require('path').relative('<frontend.root>', '<后端目录>'))"`，monorepo 里两者是同级子目录时结果是 `../<后端>`；直接抄项目根相对路径会让 Linkage Miner 找不到后端、静默退化成 REQ-only
9. **★ 登录链路探测（决定 `login.flow` 与 fixture 模板，逐项落结论；不要预设「本地账号密码直登」）**
   - **9a 判定 flow**：在前端 `src/` grep `VUE_APP_SSO` / `SSO` / `SSOLogin` / `ssoLogin` / `VUE_APP_SUB_LOGIN_URL`，以及路由守卫（`permission*.js` / `router/*.ts`）里 `location.href =` 跳向**非本站 origin**。有 SSO 机制 ≠ 开启：读前端各 `.env.<profile>` 里 `VUE_APP_SSO` 的实际值（同一仓库常 dev=0 / sit=1），**flow 跟目标环境走，Step 2 必须问目标环境**；无 SSO 机制 → flow=`local`
   - **9b flow=`local`**（被测前端自己的登录页）：找登录页源码（`src/views/Login.vue` / `login.vue` 或路由 `/login`）确认字段定位器（el-input 等组件库通常无 `name` 属性，按 `placeholder` / `type` 定位；`el-button` 渲染为 `<button type="button">` 不是 `type=submit`，按 class/文案定位）、有无租户/企业名称首字段（`v-if="tenantEnable"`）、有无滑块/验证码（`Verifition` / `captcha` 类组件，开关看**目标环境**的 `VUE_APP_CAPTCHA_ENABLE`）、路由模式（hash / history）、成功跳转判定（离开 `/login`）、token 存储的 localStorage key
   - **9c flow=`sso`**（守卫跳外部门户）——链路上**每个节点都要探**，探完产出一张链路表（Step 2 原文贴给用户确认）：

     | 节点 | 探什么 | 落到 config |
     |------|--------|------------|
     | 入口 | 被测前端在目标环境的访问地址（从 env / 部署配置推；**scheme 用 env 里写的，别默认 https**） | `login.url` / `health_check.url` |
     | 跳转 | `SSOLogin()` 类函数：门户地址变量（`VUE_APP_SUB_LOGIN_URL` 等）在目标环境 env 的值 → 取域名；`redirectUri` 拼的是 `<origin> + 哪个路径`；clientId 记下，**clientSecret 不记、不入任何文件** | `login.sso.portal_host` / `callback_path` |
     | 门户表单 | 门户在同仓（如 `wlclouds-sub-login/`）→ 找它的登录表单组件，探账号/密码定位器、登录按钮 class、**租户是输入框还是门户 env 决定**（`VITE_APP_DEFAULT_LOGIN_TENANT` 一类）、**点登录前的必做步骤**（协议勾选 checkbox、`:disabled="!canSubmit"` 这类按钮禁用条件、必须停在哪个 tab）；门户不在同仓 → 只能探到跳转目标，字段留空、Step 2 让用户补或冒烟时对照门户页面填 | `login.fields.*` / `submit_button` / `sso.pre_submit` |
     | 门户 UI 库 | 门户 `package.json` 的组件库依赖（常与被测前端不同：被测 element-ui / 门户 element-plus）→ 错误提示节点 | `login.sso.portal_ui_lib` / `error_toast` |
     | 门户验证码 | **门户自己的** `.env*` 里 `VITE_APP_CAPTCHA_ENABLE` / `VUE_APP_CAPTCHA_ENABLE`（与被测前端的开关无关，被测关了门户可能开）→ 开则 fixture 留滑块骨架并注明 | `traps_extra` |
     | 回调页 | `redirectUri` 指向的被测前端页面源码（如 `selectCard.vue`）：是否需要操作才能进系统（选公司卡片）、点击目标 class、只属一家公司时是否自动跳过 | `login.sso.callback_action` |
     | 路由 | 被测前端与门户各自的 hash / history（影响 waitForURL 写法、reload 是否丢参数） | `traps_extra` |
     | token | 被测前端回调页（`sso.vue` 等）怎么用 code 换 token、存哪个 localStorage key | `login.token_keys` |

   - **探活**：用 env 里的 scheme `curl -sI -m 5` 入口与门户，各记可达性；**https 不通先试 http**（SIT 内网地址常是 http），再不通才记「冒烟前需先起环境 / 确认地址」
   - **链路表必须进 Step 2 确认**：9c 节点多、门户源码可能不在同仓，探测容易漏项；让用户看一眼链路再生成，比生成后冒烟失败再修便宜
10. **已有配置**：候选 e2e_root 下 `.claude/playwright-test.config.yaml`、`.env.e2e.local` 与 `.mcp.json` 是否已存在；项目根 `.claude/playwright-test.config.yaml` 若有旧版（0.2.5 及以前，`e2e_root` 带子目录名）→ 记「可迁移」，Step 3 处理
11. **★ DB 数据源探测（1.0.0 起默认开启 DB 验证）**：在后端仓库（B8 的 `backend.repo_path`；没有则在前端同级目录找 `*/src/main/resources`）定位 `application-<profile>.yaml`——优先与目标环境一致的 profile（SIT 就找 `application-test.yaml`），没有再 `application-dev.yaml`；只读解析 `spring.datasource.dynamic.datasource.<key>`（没有 dynamic 就取 `spring.datasource`）的 `url` / `username` / `password`。**输出到对话与汇总时必须打码**：url 只显示到库名、口令显示 `***`；实值只在 Step 3 写进 `<R>/.env.e2e.local`。记录：host / port / 测试库名 / 预发布库线索（部署或 restart 脚本、注释里的「预发布库」库名，常见是与测试库同主机同凭据只换库名；没有就 Step 2 问）。测试机能否连不确定就标「待验证」，Step 5 用 `auth/db.spec.ts` 实测。**不改任何后端 / 前端文件**
12. **★ 环境候选扫描（决定 Step 2「目标环境」的选项；只读）**，产出一张候选表（环境 | Web 入口 | API | SSO / 验证码 / 租户开关 | 可达性）：
    - **本地**：前端 `vite.config.*` 的 `devServer.port` / `.env` 的 `VITE_PORT`（都没有按 5173）→ `http://localhost:<port>/`，再看 `VITE_BASE_PATH` / `base` 配置拼入口路径（如 `/admin-ui-vue3/`）
    - **测试 / 生产**：前端 `.env.<profile>`（`.env.test` / `.env.sit` / `.env.prod` 等）里的 `VITE_BASE_URL` / `VUE_APP_BASE_API` / `VITE_API_URL` → 记 API 地址与 profile 名；**Web 入口**从 `deploy/*.md`、`Jenkinsfile*`、`README` 里 grep `https?://`，取与 API 主机同族的域名（如 API `tiesitapi.x.com` ↔ Web `tiesit.x.com`），探不到就在候选表标「Web 地址待确认」让用户在选项里补。**★ 扫描值只作候选、不作准**：grep 到的可能是 OSS 桶直连域名（对象存储桶可对 index.html 设 `Content-Disposition: attachment` 强制下载，浏览器访问会触发 `Download is starting` 而非渲染），也可能是内网/旧域名；候选表里标「扫描值，待用户核对」。**Web 地址的唯一事实来源是 `.env.e2e.local` 的 `E2E_BASE_URL` / `E2E_LOGIN_URL`**——init 把扫描候选填进这两行并取消注释，冒烟前必须让用户核对/改正（config 的 `login.url` / `health_check.url` 只写 `${E2E_*}` 引用作文档，不参与运行）
    - 每个候选附：登录 flow（按 9a 对该环境的 SSO 开关判定）、验证码开关（`VITE_APP_CAPTCHA_ENABLE` / `VUE_APP_CAPTCHA_ENABLE`，开 → fixture 的 `extraLoginSteps` 需实现，汇总里列为待补）、租户开关（引 B14 结论，不在这里重判）、`curl -sI -m 3` 可达性（通 → 可达；不通 → 冒烟前需先起 / 需网络）
    - **默认选测试环境**；生产只列出、不推荐
13. **e2e_root 不问（1.0.1）**：固定独立子目录——已有 `e2e/` 或 `tests/e2e/` 带 package.json → 沿用其目录名，否则 `e2e/`。仍要记录两条给汇总用：前端 `package.json` 的 `engines.node` / 前端 `.nvmrc` / `node-sass@4`、`webpack@4` 这类 Node 14 时代依赖 → 「前端锁 Node <18」提示；根 `.nvmrc` 指向 <18 → 提示用户别在根 `nvm use` 后跑 E2E（独立子目录由 `pree2e` 守卫 + `<R>/.nvmrc` 兜底）
14. **★ 多租户判定（1.1.0，决定角色是否带 tenant、env 是否生成 `E2E_*_TENANT` 行、`project.multi_tenant`）**：三处取证——① 前端各 `.env*` 的 `VITE_APP_TENANT_ENABLE`（目标环境 profile 没覆盖就取 `.env` 基础层的值，构建继承）；② 后端 `application*.yaml` 的租户开关（芋道系 `yudao.tenant.enable`；其他框架找 `tenant.enable` / `tenant.enabled`）；③ 登录页源码有无租户 / 企业名称字段（`tenantEnable` / `tenantName` / `v-if="tenantEnable"`；flow=sso 看**门户**表单）。裁决：前端 true **或** 后端 true → 多租户（`project.multi_tenant: true`）；两者都 false 且登录页无租户字段 → 单租户（`false`）；前后端矛盾（如前端 false 后端 true）→ **以目标环境前端构建值为准**（登录页渲不渲染租户字段由前端决定，fixture 填不填看它），Step 2 加一题让用户确认；探不到任何开关 → 按登录页有无租户字段判，都没有按单租户。**落到 Step 3**：多租户 → `login.fields.tenant` 填定位器、`login.tenant: "${E2E_<DB>_TENANT}"`、env 两组凭据各带 `E2E_<DB>_TENANT=` 行、`db_verify.notes` 写「多租户表强制 tenant_id」；单租户 → `login.fields.tenant` 留空（fixture 的 `TENANT_INPUT=''` 自动跳过）、`login.tenant` 留空、env 删掉 `<tenant.line.*>` 占位行、`db_verify.notes` 不写租户段

## Step 2 — AskUserQuestion（单次最多 4 题，探测明确的不问）

**第一批（布局与目标，最多 4 题）**：
1. **e2e_root 不问**（1.0.1）：固定独立子目录（B13 的结论直接用，汇总里说明）
2. **frontend.root / pkg_manager / ui_lib / test_dir**：多前端时让用户选 frontend.root；探测值作为推荐项；子目录布局下 test_dir 推荐 `"."`，**pkg_manager 固定 npm 不问**（init 生成的就是 npm 工程：scripts / `pree2e` / `npm install`；前端用 pnpm / yarn 不影响 e2e 子目录）
3. **backend.repo_path**：探测到的候选（**已换算成相对 frontend.root**，见 B8）/ 「无后端仓库（REQ-only）」
4. **★ 目标环境**：选项**直接取 B12 的候选表**——「测试环境（SIT）（推荐）」放第一项、默认；「本地」；探到的其他环境；Web 地址待确认的在 description 注明「选后请在备注补 Web 入口」。每个选项的 description 写：Web 入口 + API + SSO / 验证码 / 租户开关 + 可达性。选定后：该环境的 Web 入口（+ 登录路由）填入 `.env.e2e.local` 的 `E2E_LOGIN_URL`、origin 填 `E2E_BASE_URL`（**B12 扫描值只是候选，务必在汇总里提示用户核对是不是浏览器实际访问的地址**——见 B12 / Step 5）；config 的 `login.url` / `health_check.url` 写 `${E2E_LOGIN_URL}` / `${E2E_BASE_URL}` 引用（文档记录，fixture 不读）；`backend.api_prefix` = 该环境 API 前缀；`login.flow` 跟所选环境的 SSO 开关走，不是跟仓库里有没有 SSO 代码走

**第二批（最多 4 题；5 / 6 / 8 每次都问，7 仅 sso 或有疑点时问；B14 前后端矛盾时加一题「多租户判定」）**：
5. **角色不问**（1.0.1；1.1.0 起凭据按库分套）：默认单角色 `DEFAULT`（`login.accounts: []`），`.env.e2e.local` 按 B11 探到的库**各生成一组**凭据——`E2E_TEST_USERNAME` / `E2E_TEST_PASSWORD`，探到预发布库再加 `E2E_PREPROD_*` 一组（没探到就删掉 PREPROD 组）；多租户项目（B14）两组各带 `E2E_<DB>_TENANT` 行，单租户没有。config 的 `login.tenant / username / password / storage_state` 一律写 `<DB>` 形态（`${E2E_<DB>_USERNAME}`、`.auth/<DB>/storage_state.json`），`fixtures/roles.ts` 运行期按 `E2E_DB_DATABASE`（默认 `db_verify.default`）替换。多角色由用户后续手动维护；汇总里写明「至少填默认库那一组的凭据才能冒烟」
6. **★ DB 目标库**：固定两个选项「测试环境库（推荐）」/「预发布环境库」，**库名来自 B11 的探测、不让用户填**（description 直接写探测到的库名，host 打码；再补一句「选定后默认用这个库那组登录凭据」）；只探到一个库且没有预发布库线索时，预发布选项的 description 写「未探到预发布库，选 Other 填库名」。选定 → `db_verify.default` = `test` / `preprod`，**同时决定 `<DB>` 的默认替换值与默认用哪一组登录凭据**。**不再问「开不开」**——默认开，不可达时自动退化 API-only
7. **★ 登录链路确认**（`flow=sso` **必问**；`local` 探测有疑点时才问）：把 9c 链路表**原文贴进 question**（入口 → 门户 → 表单字段 / 按钮 / 必做步骤 → 回调页 → 进系统），让用户逐节点核对。选项：「按探测结果生成（推荐）」/「门户字段我手动补」（门户不在同仓、字段探不到时）/「链路有误，我在备注里纠正」（选了就按备注改 config 再生成）。**不要跳过这题直接生成**：sso fixture 有五个节点，探错一处冒烟必挂，而用户看一眼链路只要十秒
8. **★ e2e 目录是否入库**：默认「暂不入库（调试阶段）」→ Step 3 把 `<e2e_root>/` 写进 git 根的 `.git/info/exclude`（**本地忽略，不改仓库的 .gitignore、不产生任何待提交改动**）；选「入库」→ 只按 Step 3 生成 `<R>/.gitignore`，git 根不动

## Step 3 — 生成（缺什么补什么，已存在一律跳过；安装与验证无条件执行）

**执行环境（先于一切命令）**：所有 Bash 命令前缀 Step 1 A1 探到的 Node ≥18（`export PATH="$HOME/.nvm/versions/node/vX/bin:$PATH"`；当前 shell 已 ≥18 则省略）。探不到任何 ≥18 → **到此停止**，贴安装命令（`nvm install 20` 或 `brew install node@20`），告诉用户装完重跑 `/wl-e2e:init`。

**已存在文件的处理**：跳过并在汇总里说明「已存在，未改动」；Step 1 B7 标记「不达标」的在汇总里给出具体补丁（缺 `@playwright/test` / `@types/node` / `typescript` → `cd <R> && npm i -D @playwright/test@<PW_VER> @types/node@<Node 主版本> typescript`；旧 config 缺 `E2E_CHROMIUM_EXECUTABLE` / `moduleProjects` → 建议备份后按模板重生成，不要静默沿用）。

1. **`<R>/.claude/playwright-test.config.yaml`**（核心产物，在 e2e_root 下，两种布局都是；`<R>` 为 `.` 时即项目根 `.claude/`。已有且达标则跳过）：以插件 `references/config-defaults.yaml` 为模板，填入 Step 1/2 确认的值：`project.e2e_root` 填 `.`（config 就在 e2e_root 里）、`pkg_manager`（子目录布局固定 npm）、`ui_lib`、**`multi_tenant`（B14 结论）**；`frontend.root` / `views_root` **相对 `<R>`**（根布局同仓为 `.`；子目录布局下被测前端是兄弟目录，用 `node -e "console.log(require('path').relative('<R>', '<frontend.root>'))"` 换算成 `../<前端>`）、`test_dir` / `fixtures_auth` / `fixtures_session`（相对 e2e_root）；`login.flow` + `login.*`（含 `fields.tenant`——**多租户填定位器、单租户留空 `""`**、`token_keys`、**`accounts[]`**——1.0.1 不问角色，默认留空 `[]`（= 单角色 `DEFAULT`，沿用 `username` / `password` / `storage_state`）；**1.1.0 凭据按库分套**：`login.tenant`（多租户）/ `username` / `password` 一律写 `${E2E_<DB>_…}`，`storage_state` 写 `.auth/<DB>/storage_state.json`，`<DB>` 由 `fixtures/roles.ts` 运行期按 `E2E_DB_DATABASE`（默认 `db_verify.default`）替换；accounts 注释保留两项带 `<DB>` 的示例供用户手动加；flow=sso 时再填 `login.sso.*` 五项——`portal_host` / `portal_ui_lib` / `pre_submit` / `callback_path` / `callback_action` / `error_toast`，探不到的留空并在汇总列为待补）；`backend.*`（`repo_path` 用 B8 换算后的相对 frontend.root 路径）；`db_verify.*`（`enabled: true`、`database.test` / `preprod` 填库名、`default` 按 Step 2 Q6、`helper` = `<test_dir>/fixtures/db.ts`、`cred_source` 只写「在 .env.e2e.local」的指引、`notes` 多租户时写「多租户表强制 tenant_id」）；**`login.url` 写 `${E2E_LOGIN_URL}`、`health_check.url` 写 `${E2E_BASE_URL}`（都只是文档记录，fixture / playwright.config 不读 config 的这两个字段；真实地址在 .env.e2e.local，B12 扫描值可能不准，禁止把扫描出的地址写死进 config 当事实来源）**；**`traps_extra` 写入本次探测到的项目专属陷阱**（UI 库定位器特点、路由模式、多租户、微前端、SSO 链路、门户验证码、scheme、Node 版本要求、执行位置、MCP 布局等）。敏感值（`login.*` 的 username / password / tenant）一律写 `${ENV_NAME}` 引用，不写明文；**DB 连接串 / 口令不进 config**；SSO 跳转参数里的 clientSecret 不进任何文件；**`yunxiao`（可选）段保持模板默认 `case_dirs: {}`，由用户按系统菜单补齐页面 → `<中心>|<页面>` 映射、`cross_dir` 与 `label`**——插件 `skills/yunxiao-import-cases/scripts/gen_cases_xlsx.py` 据此从 `docs/test.cases.md` 机械生成并校验云效 12 列 xlsx，未配映射时脚本按标题第一段兜底并提示补齐
   - **旧版迁移（B10 记了「可迁移」时）**：把项目根 `.claude/playwright-test.config.yaml` 移到 `<R>/.claude/`，`e2e_root` 改 `.`，`frontend.root` / `views_root` 按上面的 `path.relative` 改成 `../<前端>`（`backend.repo_path` 相对 frontend.root、`test_dir` / `fixtures_auth` / `storage_state` 相对 e2e_root，均不变），项目根那份删除——根目录从此不留任何 E2E 文件

2. **★ 独立子目录布局（e2e_root ≠ "."）——根目录 package.json / .gitignore 一律不动**，在 `<R>/` 下生成：
   - **`<R>/package.json`**：`name: "<project>-e2e"`、`private: true`、`engines.node: ">=18"`、`devDependencies: { "@playwright/test": "<PW_VER>", "@types/node": "<Node 主版本>.x", "typescript": "^5", "mysql2": "^3", "yaml": "^2" }`（`@playwright/test` 按 Step 1 A2 精确锁；`@types/node` + `typescript` 是流水线 `tsc` 校验的必需项——fixture 用到 `process` / `__dirname` / `node:fs`，缺了必报 `Cannot find name 'process'`，且 `npx tsc` 会去下载；`mysql2` 是 1.0.0 的 DB 只读助手 `fixtures/db.ts` 的驱动；`yaml` 是 1.0.1 的 `fixtures/roles.ts` 运行期解析 config 用的），scripts：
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
   - **`<R>/.gitignore`**：`node_modules/`、`.env.e2e.local`、`.auth/`、`test-results/`、`playwright-report/`、`.playwright-mcp/`（MCP 浏览器页面快照与 console log，server cwd 在 e2e_root）、`.playwright-artifacts-*/`（runner 被强杀时的残留）、`blob-report/`（让子目录完全自治，不改根 .gitignore）
   - **`<R>/tsconfig.json`**（无则生成）：
     ```json
     { "compilerOptions": { "target": "es2022", "module": "esnext", "moduleResolution": "bundler", "lib": ["es2022", "dom"],
         "types": ["node"], "strict": false, "esModuleInterop": true, "skipLibCheck": true, "noEmit": true },
       "include": ["playwright.config.ts", "**/*.ts"], "exclude": ["node_modules", "**/test-results", "playwright-report"] }
     ```
     （编辑器类型提示 + `npx tsc --noEmit` 直接可用；参数与流水线「代码检查（单次三项）」的 tsc 命令一致、非 strict，避免代理生成的 spec 满屏红）
   - **`<R>/playwright.config.ts`**：按插件 `references/playwright-config-template.ts` 生成，只替换 `<test_dir>`（填 config 值）。**模板的 `baseURL` 已改为只读 `process.env.E2E_BASE_URL`、无占位符、不设硬编码兜底**——不要再把扫描地址写进这里（地址唯一来源是 .env.e2e.local）。1.0.0 起模板**不再有 `<login.storage_state>`**——登录态由 `fixtures/session.ts` 按角色注入，config 不全局注入
   - **`<R>/.env.e2e.local`**：按插件 `references/env-local-template.env` 生成（占位符：`<base_url>` / `<login.url>` / `<pw_ver>` / `<rev>` / `<browser.note>` / `<tenant.line.test>` / `<tenant.line.preprod>`）。**登录段按库分两组**（1.1.0）：测试库组 `E2E_TEST_USERNAME=` / `E2E_TEST_PASSWORD=`、预发布库组 `E2E_PREPROD_USERNAME=` / `E2E_PREPROD_PASSWORD=`（B11 没探到预发布库就删掉 PREPROD 整段）；`<tenant.line.test>` / `<tenant.line.preprod>` 多租户项目（B14）替换为 `E2E_TEST_TENANT=` / `E2E_PREPROD_TENANT=` 各一行、单租户项目删掉该行；**值留空由用户填**；「加角色」三步说明照模板（1.0.1 不问角色，多租户 / 多账号由用户后续手动维护）。**地址段（唯一来源）**：`<base_url>` / `<login.url>` 两项**取消注释、填入 Step 2 Q4 选定环境的扫描候选**（`<base_url>` 填 origin、`<login.url>` 填登录页完整 URL），模板已附「扫描值可能不准、冒烟前请核对」注释；**绝不让 fixture 模板用扫描地址做硬编码兜底**——fixture 只读这里，缺失即报错。**DB 段由 init 从 Step 1 B11 探到的后端 yaml 预填**（1.0.0，用户裁决，凭据只落这个文件）：`<db.url.test>` = 测试库 jdbc url 原文、`<db.url.preprod>` = 把测试库 url 的库名换成预发布库名（没有预发布库则与测试库相同）、`<db.user>` / `<db.pass>` = yaml 原值；`E2E_DB_DATABASE=` 留空。文件已 gitignore，汇总里只说「已预填」，不复述任何值
   - **登录 fixture 与 spec**：`frontend.fixtures_auth` 为空且无现成 auth spec → **按 `login.flow` 选模板**生成 `<R>/<test_dir>/fixtures/auth.ts`：
     - `flow=local` → `references/auth-fixture-template.ts`（成功判定「离开 /login」）
     - `flow=sso` → `references/auth-fixture-sso-template.ts`（成功判定「回到被测 origin 且离开回调页」）。**不要拿 local 模板改造成 sso，也不要手写判定**：sso 模板的「等门户域 → 清门户 localStorage → pre_submit → 回到 origin 判定 → 回调页操作 → 之后才落盘」六处是有序的，缺一处冒烟必挂；local 模板的「离开 /login」在 sso 链路上 goto 一返回就误判成功
     - 占位符替换为 config 值：`<e2e_root.from_fixtures>` 填 fixtures 目录到 e2e_root 的相对路径（test_dir 为 `.` 时是 `..`、`tests/e2e` 时是 `../..`）；`<db_verify.default>` 填 config 值（fixture 不传参时默认用哪组凭据）；`<login.storage_state>` 保留字面 `<DB>` 不要替掉（fixture 内按 `E2E_DB_DATABASE` 替换）；`<login.fields.tenant>` 单租户填 `''`；错误提示节点 local 按 `ui_lib`、sso 按 `login.sso.error_toast`（门户 UI 库）；滑块/验证码段留骨架并注明「参照项目内已有实现补全」。**地址不做占位符替换**：模板的 `LOGIN_URL` 已改为只读 `process.env.E2E_LOGIN_URL`、无 `<login.url>` 兜底、缺失即报错（sso 模板的 `APP_ORIGIN` 空地址时给占位值以防模块加载崩溃，login() 内仍先校验）；地址唯一来源是 .env.e2e.local，禁止把扫描值写回 fixture
     - login spec 按插件 `references/login-spec-template.ts` 生成 `<R>/<test_dir>/auth/login.spec.ts`（`<fixtures.auth.import>` 填 `../fixtures/auth`、`<fixtures.import>` 填 `../fixtures`；1.0.1 起 spec **运行期经 `fixtures/roles.ts` 取角色清单**，不再生成 `ACCOUNTS`；1.1.0 起用例标题带库名「角色 DEFAULT（库 test）」）。**spec 对 flow 不敏感**：成功判定调 fixture 导出的 `isLoginComplete`，init 不要改写判定表达式
   - **★ 共享会话 fixture（1.0.0 必生成）**：`frontend.fixtures_session` 为空且无现成文件 → 按插件 `references/session-fixture-template.ts` 生成 `<R>/<test_dir>/fixtures/session.ts`：只替换 `<e2e_root.from_fixtures>`（同上）。**模板的 `BASE_URL` 已改为只读 `process.env.E2E_BASE_URL`、无 `<base_url>` 占位符、不设硬编码兜底**（且 `loadLocalEnv()` 已移到读取之前）——地址唯一来源是 .env.e2e.local，不要把扫描地址写进 fixture；1.0.1 起 session.ts **不写死角色**，运行期从 `./roles` 读 config；再按 `references/roles-template.ts` 生成 `<R>/<test_dir>/fixtures/roles.ts`（占位符 `<e2e_root.from_fixtures>` 同上；1.1.0 起它负责把 config 里的 `<DB>` 按当前目标库替换——`${…}` 内大写拼 env 变量名、路径小写拼目录，并导出 `currentDb()`）。业务 spec 从这里导入 `test` / `expect`（整次运行一个浏览器、一角色一窗口、`pages('<ROLE>')` 切角色；角色清单运行期来自 config `login.accounts[]`，为空时只有 `DEFAULT`）
   - **★ DB 只读助手 + 冒烟 spec（1.0.0 必生成）**：按插件 `references/db-helper-template.ts` 生成 `<R>/<db_verify.helper>`（默认 `<test_dir>/fixtures/db.ts`，`<e2e_root.from_fixtures>` 同上、`<db_verify.default>` 填 config 值）；按 `references/db-spec-template.ts` 生成 `<R>/<test_dir>/auth/db.spec.ts`（`<fixtures.import>` 填 `../fixtures`）
   - **★ 不入库（Step 2 Q8 选「暂不入库」时）**：`<git根>/.git/info/exclude` 不存在则创建、没有 `<e2e_root 相对 git 根>/` 这一行就追加（如 `e2e/`）；**不改仓库的 `.gitignore`**。选「入库」则跳过本条。汇总里写明用的是哪种方式
   - 写完 config 后回填 `frontend.fixtures_auth: <test_dir>/fixtures/auth.ts` 与 `frontend.fixtures_session: <test_dir>/fixtures/session.ts`、`db_verify.helper: <test_dir>/fixtures/db.ts`
   - **★ `<R>/.mcp.json`（项目级，入库；两种布局都生成、都落在 e2e_root，已有且达标则跳过）**——让 MCP 用 e2e 本地 playwright + 本目录 config（本插件 MCP 一律项目级，不走 user 级 `claude mcp add`）：
     ```json
     {
       "mcpServers": {
         "playwright-test": {
           "command": "node",
           "args": ["node_modules/@playwright/test/cli.js", "run-test-mcp-server", "--config", "playwright.config.ts"]
         }
       }
     }
     ```
     **为什么落在 e2e_root 而不是 git 根**：Claude Code 启动 MCP 子进程的 cwd = **会话启动目录**，`.mcp.json` 里的相对路径按它解析。0.2.4 及之前把文件放 git 根、args 写 `<R>/node_modules/...`，只有从 git 根启动才对；用户习惯 `cd e2e` 再进 Claude Code 时，Claude Code 会向上读到 git 根的 `.mcp.json` 却以 `e2e/` 为 cwd，拼成 `e2e/e2e/node_modules/...` → `MODULE_NOT_FOUND` → `CONNECTION_CLOSED`，原地反复重进也救不回（实测从 `e2e/` 启动 0/3 成功、从根启动 6/6 成功）。放在 e2e_root 后两种布局 args 完全一致，**用户从 e2e_root 启动 Claude Code 即可用**；根布局下 e2e_root 就是项目根，行为与旧版相同。子目录布局迁移：git 根若残留旧版 `.mcp.json`（args 带子目录前缀）→ 删除，**不要留两份**（Claude Code 会向上合并读到它，在 e2e/ 启动时仍会以错误路径再起一个必败的 server）。
     为什么必须是本地 cli：user 级 `npx playwright run-test-mcp-server` 跟全局 playwright 版本走、从 git 根启动时 cwd 下没有 config：代理的 `browser_*` 必须先 `*_setup_page`（依赖 config 的 project / testDir），没有 config 整条浏览器链路不可用（实测 `browser_navigate` 报 `Must setup test`）；`test_list` / `test_run` 还会把整个仓库其它 `*.spec.ts`（vitest 等）全扫进来报错，且 e2e 本地 `@playwright/test` 与全局 loader 是两份实例，报 `did not expect test.use() to be called here`，**实测 0 tests；加 `--config` 也不行**。唯一可用形态是用 e2e 本地 cli（实测可列出测试）。服务器名必须叫 `playwright-test`（代理的 `tools:` 按 `mcp__playwright-test__*` 引用）；本机若有同名 user 级注册，Step 5 建议删除，不要留两份；首次从 e2e_root 打开 Claude Code 会请求批准该项目 MCP
   - **★ `<R>/README.md`（1.2.0 必生成；已有不覆盖）**：按插件 `references/README-template.md` 生成——这是 e2e 目录的说明书，解决「init 产出十几个文件、用户不知道哪些要管」的问题：开头就是「你只需要碰这 3 处」（`.env.e2e.local` 填凭据 / `<模块>/docs/` 看计划用例 / `<模块>/reports/` 看结果），其余全是机器用的；随后是逐文件说明表（作用 / 谁维护 / 入库与否）、模块目录布局（`docs/` + `reports/` + spec 在根 + `test-results/`）、常用命令、入库说明。占位符替换：`<project>` 填 config `project.name`；`<date>` 今天；`<version>` 填本插件 `.claude-plugin/plugin.json` 的 version；`<R>` 为 `.` 时整行删掉（命令直接在本目录跑），否则填 e2e_root 目录名；`<入库状态>` / `<入库说明>` 按 Step 2 Q8 二选一——「暂不入库」：状态写「暂不入库（已写入 git 根 `.git/info/exclude`，仓库零改动）」，说明写「本目录已加入 git 根 `.git/info/exclude`，`git status` 看不到；将来要入库只需删掉那一行，敏感文件由本目录 `.gitignore` 挡住」；「入库」：状态写「入库（敏感文件由本目录 .gitignore 挡住）」，说明写「本目录随仓库走；`.env.e2e.local` / `.auth/` / `test-results/` / `playwright-report/` 已忽略；同事 clone 后 `npm install` + 填自己的 `.env.e2e.local` + 从本目录启动 Claude Code」。`<test_dir>` 下已有业务模块目录时在布局段列出（通常 init 时还没有，由 e2e-test-pipeline 之后生成）。**老项目重跑 init 只补 README、不动其他文件**（已有文件一律跳过的总原则不变）
   - **安装与验证（无条件执行，不管上面文件是否本次生成）**：
     ```bash
     cd <R> && npm install --no-audit --no-fund     # 慢/失败可加 --registry=https://registry.npmmirror.com
     cd <R> && npm exec -- playwright test --list   # 必须列出 auth/login.spec.ts（默认一条「角色 DEFAULT（库 test）」，多角色时每角色一条）+ auth/db.spec.ts；0 tests 或报错即失败，带现场回到本步排查
     ```
     浏览器按 Step 1 A3 判断，不在这里装。`--list` 验证的是「依赖装好、config 与 spec 可编译」，不跑浏览器

3. **项目根布局（e2e_root = "."）**：`.env.e2e.local` 同模板在根（按库两组凭据 + `<tenant.line.*>` 按 B14 + 加角色说明 + DB 预填同上）；`.gitignore` 追加缺失项（`.env.e2e.local`、`<test_dir>/.auth/`、`test-results/`、`playwright-report/`、`.playwright-mcp/`、`.playwright-artifacts-*/`、`blob-report/`）；根 package.json devDependencies **只补缺的**：`@playwright/test@<PW_VER>` 锁版本新增；`@types/node` / `typescript` **已存在则不动**（版本以项目为准，别把前端自己的 TS 升级了），缺失才加（`@types/node@<Node 主版本>`、`typescript@^5`）；`mysql2` 缺失才加（`^3`）、`yaml` 缺失才加（`^2`）；`playwright.config.ts` 同一模板生成到根；`tsconfig.json` 无则按上面生成（已有则不动）；fixture（auth / session / roles / db）/ login spec / db.spec 同模板，`<e2e_root.from_fixtures>` / `<e2e_root.from_auth>` 按 test_dir 深度填；**MCP**：同样在 e2e_root（= 项目根）生成 `.mcp.json`，内容与上面完全一致（args 相对 e2e_root、无前缀），不走 user 级注册；`README.md` 同模板生成在根（`<R>` 为 `.`，命令段去掉 `cd` 行）；同样无条件 `npm install` + `--list` 验证

## Step 4 — 冒烟指引（生成完给用户可复制的命令清单）

**前置三项**（任一不满足先解决，别急着跑）：① Node ≥18（`cd <R> && nvm use` 或 Step 3 的 PATH 前缀）；② **核对并确认 Web 地址**（地址唯一来源是 `.env.e2e.local` 的 `E2E_BASE_URL` / `E2E_LOGIN_URL`；B12 扫描值只是候选、可能不准——用 `curl -sI <E2E_BASE_URL>` 探可达性，若响应头带 `Content-Disposition: attachment` / `x-oss-force-download` 说明是 OSS 桶直连、浏览器会触发 `Download is starting`，必须换成浏览器实际访问的自定义域名；不通则先起前端 dev server / 后端，或改 `.env.e2e.local` 指向已起的环境）；③ 浏览器（pinned revision 已在则直接跑；缺失但有其他本地 chromium 则先 `export E2E_CHROMIUM_EXECUTABLE=<可执行文件路径>`；本地一个都没有才 `npm exec -- playwright install chromium`，国内先 `export PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright`；详见 skill Pre-flight 第 2 条）。

**所有命令在 e2e_root 下执行**（`<R>` 为 `.` 时省略 `cd`）：

```bash
cd <R>
export PATH="$HOME/.nvm/versions/node/vX/bin:$PATH"   # 仅当前 Node <18 时需要

# 1. 核对凭据：登录账号自己填——按库分两组（E2E_TEST_* / E2E_PREPROD_*，多角色每组里再按 E2E_<DB>_<ROLE>_*），
#    至少填默认库（config db_verify.default）那组，要用预发布库时再填另一组；DB 连接 init 已从后端 yaml 预填，只需核对
vim .env.e2e.local

# 2. 首次登录落盘（每个角色各落一个 .auth/<DB>/<ROLE>.json，默认库）+ DB 连通探测——人类入口，同时就是冒烟
npm run e2e -- auth --reporter=line
# 等价的 agent 写法（npm 必须带 --，否则 --reporter 会被 npm 吞掉）
npm exec -- playwright test auth --reporter=line
# 切到预发布库那套（账号 / 登录态 / DB 一起切，先填好 E2E_PREPROD_*）：落 .auth/preprod/，业务 spec 用 DB / currentDb() 判当前库
E2E_DB_DATABASE=preprod npm run e2e -- auth --reporter=line
# 只测 DB（切预发布库时）：
E2E_DB_DATABASE=preprod npm exec -- playwright test auth -g DB --reporter=line

# 3. 跑业务模块
npm run e2e -- <模块>
npm run e2e:report        # HTML 报告在 <R>/playwright-report/
```

登录 spec 若挂：先看是不是环境没起（`ERR_CONNECTION_REFUSED` → 前置②）或某角色凭据为空（spec 抛「角色 X 缺少 E2E_TEST_USERNAME」——检查默认库那组填了没；切了 `E2E_DB_DATABASE=preprod` 则检查 PREPROD 组），再按插件 `known-traps.md`「登录 / 工程环境」两节排查（storageState / 登录弹回 / 滑块 / 租户缺失 / Node 版本 / 在根目录跑）；`db.spec` 若挂看错误里的 host / 库名——多半是本机不在数据库白名单，找运维加白或改用 `.env.e2e.local` 里可达的库；仍不通则把失败现场（`<R>/<test_dir>/auth/test-results/*/error-context.md`）反馈给助手修 fixture，**不要手改 config 之外的插件文件**。

## Step 5 — 汇总报告

- **目录树**：已写入 `<R>/README.md`（逐文件作用 / 谁维护 / 入库状态 + 「只需碰 3 处」），对话里只列**本次新生成**与**跳过（已存在）**的文件，不再重复整棵树；标明根目录留下了什么（独立子目录布局下**不留任何 E2E 文件**：config 与 `.mcp.json` 都在 `<R>/` 下；根布局下两者在项目根 `.claude/` 与根）
- **★ 入库方式（Step 2 Q8）**：「暂不入库」→ 写明已把 `<e2e_root>/` 加入 git 根 `.git/info/exclude`（`git status` 看不到 e2e 目录，仓库零改动）；「入库」→ 写明只生成了 `<R>/.gitignore`，`.env.e2e.local` / `.auth/` 等已忽略
- **★ 多租户 / 角色与窗口**：先写 B14 结论——「多租户（前端 `VITE_APP_TENANT_ENABLE=<值>` + 后端 `yudao.tenant.enable=<值>`，登录页有租户字段）」或「单租户（依据…）」→ `project.multi_tenant` 的值与出处。1.0.1 起默认单角色 `DEFAULT`（`login.accounts` 留空），**1.1.0 起凭据按库分两组**（`E2E_TEST_*` / `E2E_PREPROD_*`，登录态 `.auth/test/` / `.auth/preprod/`，`<DB>` 由 roles.ts 运行期替换），提醒「至少填默认库那一组才能冒烟，要用预发布库时再填另一组」；给出**加角色三步**（config `login.accounts` 加项（值带 `<DB>`）→ `.env.e2e.local` 每个库加 `E2E_<DB>_<NAME>_*` → `npm run e2e -- auth` 重落登录态；第一项 = 默认角色，非空后 DEFAULT 不再生效，不用重跑 init）。一句话说明运行形态——整次运行一个浏览器进程、一角色一窗口、用例间复用，业务 spec 用 `pages('<ROLE>')` 切角色、`session.ts` 的 `DB` / `roles.ts` 的 `currentDb()` 取当前库，多角色联动严格按用例步骤顺序
- **★ DB（1.0.0）**：目标库（`test` / `preprod` 的库名，host 打码）、`auth/db.spec.ts` 的实测结果（ok / 不可达原因）、切库方式 `E2E_DB_DATABASE=preprod`——**账号 / 登录态 / DB 一起切**，切完先 `npm run e2e -- auth` 重落该库的登录态再跑业务；连接信息已预填在 `.env.e2e.local`，提醒**不要复制到其他文件**；哪些表是跨租户表（查时传归属租户）若已知则写进 `db_verify.notes`
- **怎么进入使用**：`cd <R>` → `npm run e2e -- <模块>`；agent 命令形态 `cd <R> && <PKG> playwright test <test_dir>/<模块>`；Node ≥18 要求与 `pree2e` 守卫
- **运行产物位置**：执行报告落 `<R>/<test_dir>/<模块>/reports/<yyyyMMdd-HHmm>-<test|regress>.md`（每次新建不覆盖，随目录入库）；瞬时的 `<R>/<test_dir>/<模块>/test-results/`（按模块落盘）、`<R>/playwright-report/`、`<R>/.playwright-mcp/`（MCP 浏览器快照 / console log，server cwd 在 e2e_root）；瞬时三者均已 gitignore；Playwright 每次运行开始会清空各 project 的 test-results
- **跳过了哪些（已存在）/ 不达标项与补丁**（按 Step 3 开头的规则逐条列）
- **★ MCP 状态按 Step 3 实测给动作**（两种布局统一，`.mcp.json` 在 e2e_root；不是看 `claude mcp list` 的 Connected）：
  - `<R>/.mcp.json` 已生成且 e2e_root 下 `test_list` 能列出测试 → 「**从 `<R>` 启动** Claude Code（子目录布局不要从 git 根启动，那里没有 `.mcp.json`），首次批准项目 MCP 后即可用」；`test_list` 失败 → 贴失败输出，核对 `.mcp.json` 的 args 是否为本地 cli + `--config` 且路径相对 e2e_root、`<R>/node_modules/@playwright/test/cli.js` 是否存在；连接失败看日志 `~/Library/Caches/claude-cli-nodejs/<会话目录 slug>/mcp-logs-playwright-test/*.jsonl`（按启动目录分目录，错误原文在里面）
  - 本机存在同名 user 级注册（Step 1 A4）→ 贴 `claude mcp remove playwright-test -s user`，说明「不要留两份；user 级在任何布局下都不推荐」；**不要**再给 `claude mcp add -s user` 命令，也不要换成 `npx @playwright/mcp@latest`（没有 `generator_*` / `planner_*` 工具）
- **★ 登录链路**（一行写清，flow=sso 时必列）：`login.flow` + 入口 → （门户 → 表单必做步骤 →）回调页 → 进系统；用了哪个 fixture 模板；**待补全项**逐条列（门户不在同仓导致字段探不到 / 门户验证码开但滑块未实现 / `login.sso.*` 留空的项），对应到 config 字段名
- **★ Web 地址来源与核对（必写）**：明确告诉用户「地址唯一来源是 `.env.e2e.local` 的 `E2E_BASE_URL` / `E2E_LOGIN_URL`，config 的 `login.url` 只是 `${E2E_*}` 文档引用」。列出本次填入的值（host 打码可）并标注「**B12 扫描候选，可能不准——冒烟前务必核对是不是浏览器实际访问的域名**；若响应头带 `Content-Disposition: attachment` 是 OSS 桶直连，会触发 `Download is starting`，必须换成自定义域名」。fixture 不设地址硬编码兜底，缺失会明确报错让用户去填 env
- **新机器剩余手动步骤**（按本次探测逐条列，没有的不列）：装 Node 20（若 Step 3 停在此处）/ 下载浏览器（含镜像命令）/ **核对并按需改正 `.env.e2e.local` 的 `E2E_BASE_URL` / `E2E_LOGIN_URL`（扫描候选可能不准）**/ 填默认库那组登录凭据（要用预发布库时再填另一组；多角色按「加角色」三步按需加）/ 本机加数据库白名单（db.spec 不可达时）/ 起被测环境 / 跑冒烟 / 补滑块或 SSO 待补全项（见上一条）/ 删除本机同名 user 级 MCP 注册（若有）/ 删除 git 根残留的旧版 `.mcp.json`（子目录布局迁移时，若有）/ 从 e2e_root 启动 Claude Code 并批准项目 MCP / 删掉与 e2e 冲突的根 `.nvmrc` / **按系统菜单补齐 config 的 `yunxiao.case_dirs`（页面 → `<中心>|<页面>`）与 `yunxiao.label`，供云效 xlsx 生成脚本使用**
- config 三层优先级一句话（会话内覆盖 > 项目 config > 插件默认）；提醒后续调路径直接编辑 `<R>/.claude/playwright-test.config.yaml`，无需重新 init；**换目标环境（dev ↔ sit）时 `login.flow` / `login.sso.*` / `login.fields.*` 要一起改且 fixture 要换成对应 flow 的模板**；**Web 地址改 `.env.e2e.local` 的 `E2E_BASE_URL` / `E2E_LOGIN_URL` 即可（config 只是文档引用，不用动）**；**换目标库只改 `E2E_DB_DATABASE`（或 config `db_verify.default`），不用动 config 其他字段**（`<DB>` 运行期替换）
