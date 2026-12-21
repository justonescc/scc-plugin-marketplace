# 配置 Schema — `.claude/playwright-test.config.yaml`

项目配置是插件所有路径与凭据的**唯一事实来源**。四个 agent 与 skill 的第一步都是读它；文件缺失 → 先跑 `/wl-e2e:init`。

## 三层优先级（高 → 低）

1. **会话内覆盖**：主会话派发 agent 时显式指定的值（如临时指定模块）
2. **项目配置**：`.claude/playwright-test.config.yaml`——**位置跟 e2e_root 走**：0.2.6 起子目录布局在 `<e2e_root>/.claude/`（Claude Code 从 e2e_root 启动，cwd 即是），根布局在项目根 `.claude/`；0.2.5 及以前放在 git 根的子目录布局 config 继续可用（先找 cwd，没有再找 git 根）。下文「项目根」一律指 **config 文件所在目录**（含 `.claude/` 的那一层）
3. **插件默认**：`references/config-defaults.yaml`

## 路径基准与执行目录（最重要的一条规则）

| 基准 | 适用于 | 说明 |
|------|--------|------|
| **`project.e2e_root`** | `frontend.test_dir`、`frontend.fixtures_auth`、`frontend.fixtures_session`、`login.accounts[].storage_state`、`db_verify.helper`、`.env.e2e.local`、`playwright.config.ts`、`node_modules/` | E2E 子项目根，相对 config 所在目录（项目根），默认 `.`。0.2.6 子目录布局下 config 就放在 e2e_root 里，因此填 `.`；只有 0.2.5 及以前 config 在 git 根的子目录布局才写子目录名（如 `e2e`）。**所有 playwright 命令以它为 cwd**：`cd <e2e_root> && <PKG> playwright test <test_dir>/<模块>` |
| `frontend.root` | `frontend.vue_dirs`、`backend.repo_path` | 前端仓库根，相对项目根；前后端同仓时 `"."`；0.2.6 子目录布局下被测前端是兄弟目录，写 `"../<前端目录>"` |
| 项目根（= config 所在目录） | `frontend.views_root`、config 文件本身 | agent 以 config 所在目录为基准 Glob/Read；0.2.6 子目录布局下 `views_root` 写 `"../<前端目录>/src/views"` |

- agent 在项目根用 Read / Write / Glob 操作 E2E 内部路径时，拼 **`<e2e_root>/<路径>`**（`e2e_root` 为 `.` 时省略前缀）。例（0.2.5 及以前，config 在 git 根）：`e2e_root: e2e` + `test_dir: "."` → 产出目录 `e2e/<模块>/`，登录态 `e2e/.auth/storage_state.json`；例（0.2.6 子目录布局，config 在 `e2e/.claude/`）：`e2e_root: .` + `test_dir: "."` → 相对 config 目录就是 `<模块>/`、`.auth/storage_state.json`，`frontend.root: ../wlclouds-web`。
- `test_dir` 为 `"."` 时表示模块目录直接在 e2e_root 下（`<e2e_root>/<模块>/`），路径里省略它。
- `e2e_root` 为 `"."` 时三个基准重合（根布局，以及 0.2.6 子目录布局——此时 e2e_root 自己就是「项目根」，被测前端 / 后端在兄弟目录 `../`），与 0.1.x 行为完全一致。
- **为什么要有 e2e_root**：Playwright 只在 cwd 找 config，npm 只从 cwd 向上找 `@playwright/test`。monorepo 里前端子项目常锁 Node 14（node-sass 4 / webpack 4），与 Playwright 要求的 Node ≥18 无法共存于一个 package.json，此时 E2E 必须独立成子目录、自带 package.json。根目录不留任何 E2E 文件（0.2.6 起含本 config；`.mcp.json` 同样在 e2e_root）。

### 执行前缀 `<PKG>`（按 `project.pkg_manager` 展开）

| pkg_manager | `<PKG>` | 备注 |
|-------------|---------|------|
| npm | `npm exec --` | **必须带 `--`**，否则 `--list` / `--reporter` 等 flag 会被 npm 自己吞掉，变成无参真跑 |
| pnpm | `pnpm exec` | |
| yarn | `yarn` | 直接执行 node_modules/.bin |
| bun | `bunx` | |

统一命令形态：`cd <e2e_root> && <PKG> playwright test <test_dir>/<模块> --reporter=list`。人类入口推荐 e2e_root/package.json 里的 `npm run e2e -- <模块>`（init 生成的脚本自带 `pree2e` Node ≥18 检查）。

## 字段表

| 字段 | 类型 | 默认 | 说明 |
|------|------|------|------|
| `project.name` | string | 目录名 | 项目名，用于报告标题 |
| `project.language` | string | `zh` | 计划/联动图产出语言（代码标识符保持原文） |
| `project.e2e_root` | string | `"."` | E2E 子项目根（相对 config 所在目录）。0.2.6 子目录布局 config 就在其中，填 `"."`；0.2.5 及以前 config 在 git 根时填子目录名。独立子目录时 init 在其中生成 `package.json` / `node_modules` / `playwright.config.ts` / `.gitignore`，不改根 package.json。见上「路径基准」 |
| `project.pkg_manager` | string | `pnpm` | `pnpm` / `npm` / `yarn` / `bun`；展开为执行前缀 `<PKG>`（见上表）。**独立子目录布局固定 `npm`**（init 生成的是 npm 工程，前端用 pnpm / yarn 不影响） |
| `project.ui_lib` | string | — | 主 UI 组件库（element-plus / element-ui / ant-design-vue / naive-ui…）；agent 提示词按此适配定位器策略 |
| `frontend.root` | string | `"."` | 前端仓库根，相对 config 所在项目根；前后端同仓时 `"."` |
| `frontend.vue_dirs` | string[] | `src/views`, `src/components` | Vue SFC 扫描目录（相对 frontend.root） |
| `frontend.views_root` | string | `src/views` | 业务页面根，模块定位入口（相对项目根） |
| `frontend.test_dir` | string | `tests/e2e` | E2E 根（**相对 e2e_root**）：`<test_dir>/<模块>/` 下放 spec、`test.plan.md`、`test.cases.md`、`linkage.map.md`；独立子目录布局填 `"."` |
| `frontend.fixtures_auth` | string | 空 | 登录 fixture 路径（**相对 e2e_root**）；空 = 尚未创建（init 会生成） |
| `frontend.fixtures_session` | string | 空 | 共享会话 fixture 路径（**相对 e2e_root**，1.0.0 起，如 `tests/e2e/fixtures/session.ts`）。业务 spec 从它导入 `test` / `expect`：整次运行一个浏览器进程、一角色一窗口、`pages('<ROLE>')` 切角色；空 = init 生成 `references/session-fixture-template.ts` 的副本 |
| `backend.repo_path` | string | 空 | 后端仓库路径（相对 frontend.root）。**空 → Linkage Miner 输出 REQ-only，Generator 跳过形态 C** |
| `backend.module_glob` | string | `**/module-*` | 后端业务模块目录 glob |
| `backend.api_prefix` | string | 空 | REST 前缀（如 `/admin-api`）；mock route 写 `**${API_PREFIX}/xxx**` |
| `health_check.url` | string | 空 | 被测环境入口 URL，Pre-flight 探延迟用；空 = 跳过 |
| `health_check.slow_threshold_ms` | number | `3000` | 超过视为慢窗口，提示择时重跑 / `--retries=2` |
| `login.flow` | string | `local` | 登录链路类型，init Step 1 B9 探测判定：`local`（被测前端自己的登录页直登，成功 = 离开 `/login`）/ `sso`（守卫跳外部门户登录，成功 = 回到被测 origin 且离开回调页）。**决定 fixture 模板**（`auth-fixture-template.ts` / `auth-fixture-sso-template.ts`）。同一仓库 dev 常关 SSO、sit/prod 常开，flow 跟目标环境走 |
| `login.url` | string | — | 登录入口完整 URL。`local` 填登录页；`sso` 填**被测前端入口**（守卫自动跳门户），不要填门户 URL（跳转参数含 clientSecret 不能入库） |
| `login.fields.tenant` | string | 空 | 多租户「企业名称」输入框定位；空 = 非多租户，fixture 跳过该字段。`sso` 时填**门户**表单的定位器（门户无租户输入框则留空） |
| `login.fields.username` | string | `input[name="username"]` | 用户名输入框定位（`sso` 时为门户表单） |
| `login.fields.password` | string | `input[type="password"]` | 密码输入框定位（`sso` 时为门户表单） |
| `login.submit_button` | string | `button[type="submit"]` | 提交按钮定位（el-button 渲染为 `<button type="button">`，按 class/文案定位） |
| `login.tenant` | string | 空 | 多租户企业名称，**支持 `${ENV_NAME}` 引用**（如 `${E2E_TENANT}`） |
| `login.username` | string | — | **支持 `${ENV_NAME}` 引用**，实值在 `<e2e_root>/.env.e2e.local` |
| `login.password` | string | — | 同上，禁止明文入 config |
| `login.storage_state` | string | `tests/e2e/.auth/storage_state.json` | 登录态落盘文件（**相对 e2e_root**）。1.0.0 起只作单账号兼容：`login.accounts` 为空时生效（init 包装成默认角色） |
| `login.accounts` | object[] | `[]` | **多角色清单（1.0.0 起；1.0.1 起 init 不问、默认留空）**。为空 → 单角色 `DEFAULT`（沿用 `username` / `password` / `storage_state`，env 变量 `E2E_TENANT` / `E2E_USERNAME` / `E2E_PASSWORD`）。非空 → 每项一个角色：`name`（角色键，大写字母开头、只含大写字母 / 数字 / 下划线；业务 spec 里 `pages('<NAME>')`）、`desc`、`tenant`（`${ENV}` 引用或字面量；无则不写）、`username` / `password`（**必须是 `${E2E_<NAME>_USERNAME}` 类引用**，明文抛错；实值用户填 `.env.e2e.local`）、`storage_state`（**相对 e2e_root**，一角色一文件）。**第一项 = 默认角色**；非空后单账号字段不再生效。**运行期由 `fixtures/roles.ts` 读取**：加角色 = 改 config + `.env.e2e.local` 加值 + 重跑 `npm run e2e -- auth`，不用重跑 init。多角色联动用例严格按用例步骤顺序切换窗口，禁止跨角色并行 |
| `login.token_keys` | string[] | `[]` | 登录成功后 localStorage 应出现的 key（如 `["ACCESS_TOKEN","REFRESH_TOKEN"]`）；非空时 login spec 断言 storageState 含它们 |
| `login.sso.portal_host` | string | 空 | 仅 `flow=sso`：门户域名。fixture `goto(login.url)` 后 `waitForURL` 到此域再操作 |
| `login.sso.portal_ui_lib` | string | 空 | 仅 `flow=sso`：门户 UI 库（可能与被测前端不同）→ 决定 `error_toast` 与代理定位器策略 |
| `login.sso.pre_submit` | string[] | `[]` | 仅 `flow=sso`：点登录前的必做步骤，每项一个定位器。元素含 checkbox → 确保勾选（如 `['.el-checkbox']` 勾《用户协议》，不做则按钮 `:disabled`）；否则 click |
| `login.sso.callback_path` | string | 空 | 仅 `flow=sso`：登录成功回调到被测前端的页面路径（SSOLogin 的 redirectUri，如 `/selectCard` 选公司页）；空 = 直接进系统 |
| `login.sso.callback_action` | string | 空 | 仅 `flow=sso`：回调页要点击的元素（如 `.company` 第一张公司卡片）；空 = 无 |
| `login.sso.error_toast` | string | 空 | 仅 `flow=sso`：门户登录失败的错误提示节点（element-ui/plus：`.el-message--error, .el-notification`）；空 = 只等 URL |
| `login.extra` | object | `{}` | 项目额外登录步骤（滑块/验证码/预点击等），由 auth fixture 处理 |
| `db_verify.enabled` | bool | `true` | 1.0.0 起默认开启：联动用例（形态 C）双验证（API 断言 OR DB 直查断言，任一通过即过）；DB 不可达自动退化 API-only |
| `db_verify.source` | string | `env` | 连接信息来源；1.0.0 只有 `env`（`.env.e2e.local`），字段保留便于扩展 |
| `db_verify.database.test` | string | 空 | 测试库名（init 从后端 yaml 探测填入，仅作展示 / 报告） |
| `db_verify.database.preprod` | string | 空 | 预发布库名（与测试库同主机同凭据、只换库名；没有则留空） |
| `db_verify.default` | string | `test` | 默认目标库 `test` / `preprod`；运行期用 `.env.e2e.local` 的 `E2E_DB_DATABASE` 覆盖 |
| `db_verify.helper` | string | `tests/e2e/fixtures/db.ts` | DB 只读助手路径（**相对 e2e_root**）；init 按 `references/db-helper-template.ts` 生成，导出 `queryRows` / `queryRow` / `dbHealthy` |
| `db_verify.cred_source` | string | 见默认值 | 只写「凭据在哪」的指引（`.env.e2e.local` 的 `E2E_DB_URL_TEST` / `E2E_DB_URL_PREPROD` / `E2E_DB_USER` / `E2E_DB_PASS`），不放连接串本体 |
| `db_verify.notes` | string | 空 | 驱动/只读账号/状态列存储格式（枚举名 vs 数字码）/ 哪些表是跨租户表（查询时传归属租户）等备注 |
| `traps_extra` | string[] | `[]` | 项目专属陷阱，与 `known-traps.md` 一并粘给代理 |

## `${ENV_NAME}` 引用与 `.env.e2e.local`

任何字段值可写 `${ENV_NAME}`。运行时解析顺序：进程环境变量 → **e2e_root 下**的 `.env.e2e.local`（`KEY=value` 一行一个）。

```
# e2e/.claude/playwright-test.config.yaml（入库，无敏感值；0.2.6 子目录布局，相对路径以本文件所在目录为基准）
project:
  e2e_root: .
frontend:
  root: ../<前端目录>
login:
  accounts:
    - { name: A, desc: 招标方, tenant: "${E2E_A_TENANT}", username: "${E2E_A_USERNAME}", password: "${E2E_A_PASSWORD}", storage_state: .auth/A.json }
    - { name: B, desc: 投标方, tenant: "${E2E_B_TENANT}", username: "${E2E_B_USERNAME}", password: "${E2E_B_PASSWORD}", storage_state: .auth/B.json }
db_verify:
  enabled: true
  default: test

# e2e/.env.e2e.local（gitignore，绝不入库；init 生成骨架，登录凭据用户填，DB 连接由 init 从后端 yaml 预填）
E2E_A_TENANT=测试A
E2E_A_USERNAME=zhangsan
E2E_A_PASSWORD=真实密码
E2E_B_TENANT=测试B
E2E_B_USERNAME=lisi
E2E_B_PASSWORD=真实密码
E2E_DB_URL_TEST=jdbc:mysql://host:3306/erp_sit?useSSL=false
E2E_DB_URL_PREPROD=jdbc:mysql://host:3306/erp_test?useSSL=false
E2E_DB_USER=xxx
E2E_DB_PASS=真实密码
```

规则：
- 生成 spec 时 `${ENV}` 必须先解析为运行期从 `process.env` 读取的写法（见 `auth-fixture-template.ts`），**解析后的明文不得写进任何落盘 spec**
- `.env.e2e.local` 由 `/wl-e2e:init` 创建骨架：登录凭据是 `KEY=`（空字符串）由用户填，fixture 判空要用 `||` 不能用 `??`；DB 连接串 / 账号 / 口令由 init 从后端 yaml 预填（1.0.0，用户裁决）——**只允许存在于这个文件**，不进 config、不进 spec、不进日志、不复制到其他文件
- `db_verify.cred_source` 只放「到哪找」的指引，不放 DSN 本体

## 修改配置

直接编辑 config 即可（`.claude/playwright-test.config.yaml`；子目录布局在 `e2e/.claude/`），无需重新安装插件。改完在下一轮 agent/skill 调用时自动生效（它们每次都重新读文件）。
