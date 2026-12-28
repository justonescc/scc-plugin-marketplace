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
| `project.multi_tenant` | bool | `false` | 多租户系统？**1.1.0** init Step 1 B14 探测填入（前端 `VITE_APP_TENANT_ENABLE` / 后端 `yudao.tenant.enable` / 登录页租户字段；矛盾以目标环境前端构建值为准）。`true` → `login.fields.tenant` 有定位器、`login.tenant` 为 `${E2E_<DB>_TENANT}`、DB 断言必须传 `tenantId`；`false` → 三处留空，fixture 跳过租户字段 |
| `frontend.root` | string | `"."` | 前端仓库根，相对 config 所在项目根；前后端同仓时 `"."` |
| `frontend.vue_dirs` | string[] | `src/views`, `src/components` | Vue SFC 扫描目录（相对 frontend.root） |
| `frontend.views_root` | string | `src/views` | 业务页面根，模块定位入口（相对项目根） |
| `frontend.test_dir` | string | `tests/e2e` | E2E 根（**相对 e2e_root**）：`<test_dir>/<模块>/` 模块自包含（1.2.0）——spec 与 `_helpers.ts` 放模块根，`docs/` 放 `test.plan.md` / `test.cases.md` / `test.cases.yunxiao.xlsx` / `linkage.map.md`，`reports/` 放 `<yyyyMMdd-HHmm>-<test\|regress>.md` 执行记录（每次新建不覆盖），`test-results/` 为 Playwright 瞬时产物；独立子目录布局填 `"."` |
| `frontend.fixtures_auth` | string | 空 | 登录 fixture 路径（**相对 e2e_root**）；空 = 尚未创建（init 会生成） |
| `frontend.fixtures_session` | string | 空 | 共享会话 fixture 路径（**相对 e2e_root**，1.0.0 起，如 `tests/e2e/fixtures/session.ts`）。业务 spec 从它导入 `test` / `expect`：整次运行一个浏览器进程、一角色一窗口、`pages('<ROLE>')` 切角色；空 = init 生成 `references/session-fixture-template.ts` 的副本 |
| `backend.repo_path` | string | 空 | 后端仓库路径（相对 frontend.root）。**空 → Linkage Miner 输出 REQ-only，Generator 跳过形态 C** |
| `backend.module_glob` | string | `**/module-*` | 后端业务模块目录 glob |
| `backend.api_prefix` | string | 空 | REST 前缀（如 `/admin-api`）；mock route 写 `**${API_PREFIX}/xxx**` |
| `health_check.url` | string | 空 | `${E2E_BASE_URL}` 文档引用（地址唯一来源是 `.env.e2e.local` 的 `E2E_BASE_URL`；fixture / playwright.config 不读本字段）；Pre-flight 探延迟用，空 = 跳过 |
| `health_check.slow_threshold_ms` | number | `3000` | 超过视为慢窗口，提示择时重跑 / `--retries=2` |
| `login.flow` | string | `local` | 登录链路类型，init Step 1 B9 探测判定：`local`（被测前端自己的登录页直登，成功 = 离开 `/login`）/ `sso`（守卫跳外部门户登录，成功 = 回到被测 origin 且离开回调页）。**决定 fixture 模板**（`auth-fixture-template.ts` / `auth-fixture-sso-template.ts`）。同一仓库 dev 常关 SSO、sit/prod 常开，flow 跟目标环境走 |
| `login.url` | string | — | `${E2E_LOGIN_URL}` 文档引用（地址唯一来源是 `.env.e2e.local` 的 `E2E_LOGIN_URL`；fixture 不读本字段、缺失即报错）。`local` 真实值填登录页；`sso` 填**被测前端入口**（守卫自动跳门户），不要填门户 URL（跳转参数含 clientSecret 不能入库）。init 扫描值可能不准（如 OSS 桶直连触发 `Download is starting`），由用户核对 env |
| `login.fields.tenant` | string | 空 | 多租户「企业名称」输入框定位；空 = 非多租户，fixture 跳过该字段。`sso` 时填**门户**表单的定位器（门户无租户输入框则留空） |
| `login.fields.username` | string | `input[name="username"]` | 用户名输入框定位（`sso` 时为门户表单） |
| `login.fields.password` | string | `input[type="password"]` | 密码输入框定位（`sso` 时为门户表单） |
| `login.submit_button` | string | `button[type="submit"]` | 提交按钮定位（el-button 渲染为 `<button type="button">`，按 class/文案定位） |
| `login.tenant` | string | 空 | 多租户企业名称，**支持 `${ENV_NAME}` 引用与 `<DB>` 占位符**（如 `${E2E_<DB>_TENANT}`）；`project.multi_tenant=false` 时留空 |
| `login.username` | string | — | **支持 `${ENV_NAME}` 引用与 `<DB>`**（1.1.0 init 写 `${E2E_<DB>_USERNAME}`），实值在 `<e2e_root>/.env.e2e.local` 的 `E2E_TEST_USERNAME` / `E2E_PREPROD_USERNAME` |
| `login.password` | string | — | 同上，禁止明文入 config |
| `login.storage_state` | string | `tests/e2e/.auth/<DB>/storage_state.json` | 登录态落盘文件（**相对 e2e_root**，1.1.0 起按库分目录，`<DB>` 由 roles.ts 替换为 `test` / `preprod`）。只作单账号兼容：`login.accounts` 为空时生效（init 包装成默认角色） |
| `login.accounts` | object[] | `[]` | **多角色清单（1.0.0 起；1.0.1 起 init 不问、默认留空）**。为空 → 单角色 `DEFAULT`（沿用 `username` / `password` / `storage_state`）。非空 → 每项一个角色：`name`（角色键，大写字母开头、只含大写字母 / 数字 / 下划线；业务 spec 里 `pages('<NAME>')`）、`desc`、`tenant`（`${ENV}` 引用或字面量；单租户不写）、`username` / `password`（**必须是 `${E2E_<DB>_<NAME>_USERNAME}` 类引用**，可含 `<DB>`，明文抛错；实值用户填 `.env.e2e.local`，两个库各一组）、`storage_state`（**相对 e2e_root**，`.auth/<DB>/<NAME>.json`）。**第一项 = 默认角色**；非空后单账号字段不再生效。**运行期由 `fixtures/roles.ts` 读取**（含 `<DB>` 替换）：加角色 = 改 config + `.env.e2e.local` 加值 + 重跑 `npm run e2e -- auth`，不用重跑 init。多角色联动用例严格按用例步骤顺序切换窗口，禁止跨角色并行 |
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
| `yunxiao.case_dirs` | object | `{}` | 云效用例「目录」列映射：`{ "<页面>": "<中心>|<页面>" }`，由 `gen_cases_xlsx.py` 读取，按标题第一段机械决定；按系统菜单填，不硬编码在插件里 |
| `yunxiao.cross_dir` | string | `<模块>-跨模块` | 跨页面 / 模块层名用例的目录（可含 `<模块>` 占位符） |
| `yunxiao.label` | string | 空 | xlsx「标签」列（迭代标识） |
| `yunxiao.owner` | string | `scc` | xlsx「负责人」列默认值 |
| `yunxiao.priority` / `yunxiao.type` | string | `P1` / `自动化测试` | xlsx「优先级」/「类型」列固定值（云效字段选项） |

## `${ENV_NAME}` 引用、`<DB>` 占位符与 `.env.e2e.local`

任何字段值可写 `${ENV_NAME}`。运行时解析顺序：进程环境变量 → **e2e_root 下**的 `.env.e2e.local`（`KEY=value` 一行一个）。

### `<DB>` 占位符（1.1.0，凭据按目标库分套）

被测后端某一时刻只连一个库（如 SIT 按 `DEPLOY_ENV` 切测试库 / 预发布库），E2E 的**登录账号、登录态文件、DB 直查三者必须对准同一个库**。`login.tenant` / `login.username` / `login.password` / `login.storage_state` 与 `accounts[].*` 的值可含 `<DB>`，由 `fixtures/roles.ts` 运行期替换：

| 当前目标库 | 替换值 | 来源 |
|---|---|---|
| `test` | `${…}` 内 → `TEST`，路径内 → `test` | `E2E_DB_DATABASE=test`，或留空取 `db_verify.default: test` |
| `preprod` | `${…}` 内 → `PREPROD`，路径内 → `preprod` | `E2E_DB_DATABASE=preprod` |

- `${E2E_<DB>_USERNAME}` → `E2E_TEST_USERNAME` / `E2E_PREPROD_USERNAME`（env 变量名大写）
- `.auth/<DB>/storage_state.json` → `.auth/test/storage_state.json` / `.auth/preprod/storage_state.json`（路径小写）
- **切库一个变量全切**：`E2E_DB_DATABASE=preprod npm run e2e -- auth` → 用预发布库那组账号登录、登录态落 `.auth/preprod/`、`fixtures/db.ts` 也连预发布库（它的 `activeDbName()` 与 roles.ts 同口径）。两个库账号相同时两组填一样的值。
- 老 config 不含 `<DB>` 时行为与 1.0.x 完全一致（向后兼容）；`session.ts` 导出 `DB`、`roles.ts` 导出 `currentDb()` 供业务 spec 按库分叉。
- init 只探到测试库、没有预发布库时，`.env.e2e.local` 只生成 TEST 组（PREPROD 组删除），`E2E_DB_DATABASE=preprod` 会报「角色 X 缺少 E2E_PREPROD_USERNAME」——这是预期行为。

```
# e2e/.claude/playwright-test.config.yaml（入库，无敏感值；0.2.6 子目录布局，相对路径以本文件所在目录为基准）
project:
  e2e_root: .
  multi_tenant: true
frontend:
  root: ../<前端目录>
login:
  tenant: "${E2E_<DB>_TENANT}"
  username: "${E2E_<DB>_USERNAME}"
  password: "${E2E_<DB>_PASSWORD}"
  storage_state: .auth/<DB>/storage_state.json
  accounts:
    - { name: A, desc: 招标方, tenant: "${E2E_<DB>_A_TENANT}", username: "${E2E_<DB>_A_USERNAME}", password: "${E2E_<DB>_A_PASSWORD}", storage_state: .auth/<DB>/A.json }
    - { name: B, desc: 投标方, tenant: "${E2E_<DB>_B_TENANT}", username: "${E2E_<DB>_B_USERNAME}", password: "${E2E_<DB>_B_PASSWORD}", storage_state: .auth/<DB>/B.json }
db_verify:
  enabled: true
  default: test

# e2e/.env.e2e.local（gitignore，绝不入库；init 生成骨架，登录凭据用户填，DB 连接由 init 从后端 yaml 预填）
# ---- 测试库那组（默认）----
E2E_TEST_TENANT=测试A
E2E_TEST_USERNAME=zhangsan
E2E_TEST_PASSWORD=真实密码
# ---- 预发布库那组 ----
E2E_PREPROD_TENANT=预发布A
E2E_PREPROD_USERNAME=zhangsan
E2E_PREPROD_PASSWORD=真实密码
E2E_DB_URL_TEST=jdbc:mysql://host:3306/erp_sit?useSSL=false
E2E_DB_URL_PREPROD=jdbc:mysql://host:3306/erp_test?useSSL=false
E2E_DB_USER=xxx
E2E_DB_PASS=真实密码
E2E_DB_DATABASE=
```

规则：
- 生成 spec 时 `${ENV}` 必须先解析为运行期从 `process.env` 读取的写法（见 `auth-fixture-template.ts`），**解析后的明文不得写进任何落盘 spec**；`<DB>` 由 roles.ts 替换后再取 `process.env[变量名]`，spec 里不要写死 `TEST` / `PREPROD`
- `.env.e2e.local` 由 `/wl-e2e:init` 创建骨架：登录凭据是 `KEY=`（空字符串）由用户填，fixture 判空要用 `||` 不能用 `??`；DB 连接串 / 账号 / 口令由 init 从后端 yaml 预填（1.0.0，用户裁决）——**只允许存在于这个文件**，不进 config、不进 spec、不进日志、不复制到其他文件
- `db_verify.cred_source` 只放「到哪找」的指引，不放 DSN 本体

## 修改配置

直接编辑 config 即可（`.claude/playwright-test.config.yaml`；子目录布局在 `e2e/.claude/`），无需重新安装插件。改完在下一轮 agent/skill 调用时自动生效（它们每次都重新读文件）。
