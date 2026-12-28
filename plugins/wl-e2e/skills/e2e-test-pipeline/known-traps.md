# Known Traps — E2E 测试已验证陷阱表

来源：ERP 项目试点全流程实测（每条都踩过并验证过修法）。写生成/修复提示词时把本表直接粘给代理。跨模块联动（形态 C）批次见文末「联动/韧性批次」。

> **项目专属陷阱**：本表是通用层（组件库/表格库/Playwright 层）+ 芋道系业务示例。项目踩到的新陷阱写在项目 config（`.claude/playwright-test.config.yaml`）的 `traps_extra` 数组里，与本表一并粘给代理；跑绿后欢迎沉淀回本表（提 PR/CHANGELOG）。

## vxe-table 陷阱

| 陷阱 | 修法 |
|------|------|
| **固定列是三份独立 DOM**：主表 `.vxe-table--main-wrapper`、固定左列 `.vxe-table--fixed-left-wrapper`、固定右列 `.vxe-table--fixed-right-wrapper`，行序对齐但内容按列分布 | 编号链接→固定左列副本行；操作按钮→固定右列副本行；按名称/文本筛行→主表副本。在主表行上找编号/按钮永远找不到 |
| 行编辑默认**双击**触发（`editConfig trigger: 'dblclick'`），单击进入不了编辑态 | 双击单元格后再操作内部 input |
| `edit-closed` 按"最后激活列"回调计算（如明细总价联动） | 结束编辑前先激活目标列（如双击「不含税单价」再填值），否则无计算分支、总价恒 0 |
| 空态文案「暂无数据」主表+合计表各渲染一份 | `getByText('暂无数据').first()` 或 `.vxe-table--empty-content:visible` |
| 分页是 `vxe-pager`（`.vxe-pager--next-btn`），不是 el-pagination | 不要用 `.el-pagination .btn-next` |
| 连续操作后 el-message 提示叠放 | 断言最新一条用 `.first()` |

## Element Plus 2.9 陷阱

| 陷阱 | 修法 |
|------|------|
| 空值下拉的占位文本渲染在 span（`el-select__placeholder`），**无 placeholder 属性**，`getByPlaceholder` 定位不到 | 按 form-item label 结构定位：`.el-form-item` filter hasText → `.el-select`（项目内 spec 的 `itemSelect` 类助手即此写法），选中后仍可凭 label 复位 |
| 多个下拉面板（含弹窗自动弹出的）同时存在时，全局 `.el-select-dropdown:visible` 会窜到别的面板 | 经 `input[aria-controls]` 拿到该 select 自己的面板 id，`#panelId .el-select-dropdown__item`（见 `openOwnOptions` 类助手） |
| 面板 zoom 过渡期内元素瞬时不可见/不稳定，点击偶发不中 | `clickWhenSettled`：短超时(1.5s)循环重试点击 |
| el-dropdown 不写 trigger 时默认 **hover** 触发，click 可能不展开菜单 | `hover()` + 菜单可见等待，偶发不展开时加重试循环（有头窗口被遮挡会渲染冻结） |
| `el-message-box` 确认按钮文案是「确定」，抽屉底按钮是「确 定」（带空格） | 统一用 `/确\s*定/` 正则匹配 name |

## 业务/接口陷阱（芋道系示例，其他后端栈按实际调整）

| 陷阱 | 修法 |
|------|------|
| **401 首响应**：axios 层收到 401 会刷新令牌并自动重发原请求，`waitForResponse` 捕到的是首个探测响应 | 等待最终重发的响应再断言 code=0；同步 predicate + 显式重等（async predicate 会挂起 worker 2×300s） |
| `PUT update` 与 `PUT update-status` URL 前缀互相包含 | update 断言加 `!url.includes('update-status')` |
| 反审批走 BPM：`POST /bpm/task/back`（`commonTaskBack`），不是 update-status | 按源码实际实现断言 |
| 重复运行创建用例会积累多条数据 | **不清理**（1.0.0 用户裁决：数据保留，只有删除类用例本身会删自己造的数据）。seed 统一带本次运行前缀 `e2e{MMdd-HHmm}-` 规避唯一名冲突，用例不复用历史数据；删除类用例只删自己本次建的那条 |
| storageState 会在**每次文档加载**重新注入 localStorage；hash 路由 `goto` 不重载文档 | 登录弹回场景须 `page.reload()`；令牌过期须删文件重跑 login.spec |

## 联动/韧性批次（跨模块联动试点实测）

### 跨模块联动用例（形态 C：API 铺因 → UI 验果 → API 复查）

| 陷阱 | 修法 |
|------|------|
| **create 接口只返回 id**，且新建单据不在当前 Tab 的列表刷新响应里 | create 响应拿 id → `GET <模块>/get?id` 取单号/明细；不要指望 waitForResponse 捕列表刷新 |
| **列表 Tab 按单据 type/category 隔离**（如某类核销单不出现在另一类 Tab），UI 行操作前必须切 Tab | 共享 `switchXxxTab(page, row)` 类 helper：按行 category/type 算目标 Tab，`aria-selected` 判断已选中（重复点击不触发请求，waitForResponse 会挂），否则点击 + 等 page 请求带对应参数 |
| 回写断言基准要从**单据明细实际选中行**取（选择弹窗排序 ≠ 探测接口排序） | 建单后 get?id 读 `sourceItems[0].no` / `targetItems[0].no` 再做 before 快照 |
| 金额推进状态断言写死枚举会碎 | 动态断言：`after.status === (before.unChecked - amount > 0.001 ? 'PART_XXX' : 'FULL_XXX')`（枚举常量名按项目实际状态机） |
| **反审批联动占用**：已审核的核销单会占用源单，拿历史残留单做「反审批放行」断言会被拦截（接口 600） | **不清理残留**（1.0.0）；联动用例的源单一律用本次 seed 新建（带前缀），不复用历史单据——新建源单状态可控，天然无占用 |
| 探测无配对数据时 fail 不如 skip | `test.skip(!pair, '环境无 xx 配对数据,跳过 xx 用例')` + 汇报清单 |

### vxe / EP 追加

| 陷阱 | 修法 |
|------|------|
| **el-radio-button** 的 input（original-radio）被 `<span class="el-radio-button__inner">` 拦截 pointer events | 点外层 `locator('.el-radio-button').filter({ hasText: '目标视图' })`，不要点 role=radio |
| **vxe 双表结构因视图而异**：有固定列时三份 DOM（见上表）；无固定列视图（如聚合视图）整行（含操作列）在单一 body 行，表头与 body 同层 | 先看 error-context 快照确认结构再定定位策略；聚合行 `.vxe-body--row` filter hasText + `.first()` |

### JS / Playwright 层

| 陷阱 | 修法 |
|------|------|
| helper 返回 `Promise<Locator>` 时 `.count()` 需要**双层 await** | `await (await rowActionButton(page, no, name)).count()` |
| **page.evaluate 回调上下文**：回调内引用的变量必须全部通过第二实参传入 | 签名 `async ({ url, params, method }) =>` 与实参 `{ url, params, method }` 同步改，漏一个就是 ReferenceError |
| 浏览器内探测凭证不落 transcript | `page.evaluate` 内读 localStorage 组 headers，只返回业务 JSON；token/密码不 console.log、不写文件 |
| **测试环境偶发连接重置**（`TypeError: Failed to fetch` / waitForResponse 超时但请求实际已到达并生效，留下状态残留假失败） | ① fetchWithAuth 捕 `Failed to fetch` 重试 ≤3 次（只重网络层失败，不重发已到达的写请求）；② 状态流转 waitForResponse 超时后**兜底查实际单据状态**，已是目标状态则按成功处理；③ SPA 卡加载页时每轮失败整页重载重试（显式 timeout，勿用默认=test 剩余时间） |
| 环境慢窗口全量跑会连环超时 | `--retries=2` 跑法吸收瞬时故障；判定「环境级失败」（全部超时、无断言/定位错误）时先 curl 探环境再重跑，勿盲目改用例 |

## 登录 / 工程环境（monorepo 试点实测：Vue 2 + element-ui + qiankun，E2E 独立子目录）

| 陷阱 | 修法 |
|------|------|
| **前端子项目锁 Node 14**（node-sass 4 / webpack 4 / @vue/cli-service），Playwright 要求 Node ≥18，同一 package.json 无法共存 | `project.e2e_root` 设为独立子目录（如 `e2e`），自带 package.json / node_modules / playwright.config.ts，根目录不留 E2E 文件；所有命令 `cd <e2e_root> && ...` |
| **在项目根直接 `npm exec playwright`**（依赖在 e2e_root 子目录） | npm 找不到本地包 → 回退到全局 playwright 或触发 npx 下载，报 `two different versions of @playwright/test` / 找不到 config；根目录没有 `.bin` 就说明不在 e2e_root |
| **`npm exec playwright test --list` 不带 `--`** | flag 被 npm 自己吃掉，变成无参真跑；npm 前缀一律 `npm exec -- playwright ...`（pnpm/yarn/bunx 不需要） |
| **Node <18 跑 playwright 只报语法错误**（`firstError ??= err`），看不出原因 | e2e_root/package.json 用 `pree2e` 钩子跑 `e2e:check`（`node -e` 判主版本 <18 则中文提示并 exit 1）；不要用 `npm run x --silent && y`，npm 6 的 `--silent` 会吞掉错误信息 |
| **根目录 `.nvmrc` 指向 <18**（给前端子项目用的） | 在根 `nvm use` 后跑 E2E 必炸；`.nvmrc` 放到真正需要它的前端子项目目录，根目录不要放；E2E 侧由 `pree2e` 守卫兜底 |
| **无头模式默认用 `chromium_headless_shell-<rev>`**，本地只有完整 `chromium-<rev>` | playwright.config 在 `E2E_HEADLESS=1` 且未指定 `E2E_CHROMIUM_EXECUTABLE` 时设 `channel: 'chromium'`（完整 chromium 的新无头模式），不要为 headless shell 下载 |
| **`.env.e2e.local` 骨架是 `KEY=`（空字符串）** | `process.env.X ?? default` 拦不住空串，判空用 `\|\|`；空值直接抛「缺少 E2E_X（检查 e2e_root 下 .env.e2e.local）」 |
| **登录失败干等 30s 超时**，看不出是租户/密码错 | 先到先得：`Promise.race([waitForURL(离开 /login), 错误提示节点.waitFor])`，错误提示先出现就把文案带进 Error（element-ui/plus：`.el-message--error, .el-notification`） |
| **`el-button` 渲染为 `<button type="button">`**，不是 `type=submit`；`el-input` 无 `name` 属性 | 按钮按 class/文案定位（如 `button.loginBtn`）；输入框按 `placeholder` / `type=password` 定位 |
| **多租户首字段「企业名称」必填**（`v-if="tenantEnable"`） | init B14 判 `project.multi_tenant`；多租户 → config 配 `login.fields.tenant` + `login.tenant: ${E2E_<DB>_TENANT}`（按库分套，roles.ts 运行期替换），fixture 用 `count() > 0` 条件填写；单租户 → 两处留空自动跳过 |
| **路由 history 模式**（非 hash） | 成功判定是 URL pathname 离开 `/login`（不是 `#/login`）；未登录访问业务页被守卫重定向到 `/login?redirect=...` |
| **SSO 链路用「离开 /login」判成功**（`login.flow: sso`，守卫 `SSOLogin()` 跳外部门户） | 全程 URL 不经过 `/login`：goto 入口一返回（URL 是 `/`，不含 `/login`）就误判成功，表单还没填。用 `auth-fixture-sso-template.ts`：先 `waitForURL` 到门户域 → 操作 → 成功 = URL 回到被测 origin；回调页（如 `/selectCard` 选公司）操作完、URL 离开 `callback_path` 后才算 `isLoginComplete`；storageState 在回调页操作**之后**才落盘（token 由回调页写入） |
| **门户表单有必做步骤，不做则登录按钮 `:disabled`**（如勾《用户协议》checkbox，`:disabled="!canSubmit"`） | config `login.sso.pre_submit` 列定位器（如 `['.el-checkbox']`）；fixture 对含 checkbox 的元素「确保勾选」（先 `isChecked()` 再 click，避免取消），其余直接 click。init B9 9c 扫门户表单的按钮禁用条件 |
| **门户的验证码开关 / UI 库 / 租户来源与被测前端无关** | 单独探门户自己的 `.env*`（`VITE_APP_CAPTCHA_ENABLE` 常默认 true、被测前端是 false）；门户可能是 element-plus 而被测是 element-ui → `login.sso.error_toast` 按门户 UI 库定；门户常无租户输入框（租户来自门户 env `VITE_APP_DEFAULT_LOGIN_TENANT`）→ `login.fields.tenant` 留空 |
| **SIT / 内网地址是 http，探活用了 https** | init B9 探活用 env 里写的 scheme；https 不通先试 http，再不通才判「环境没起」。`login.url` 填被测前端入口（守卫自动跳门户），不填门户 URL（跳转参数含 clientSecret 不能入库） |
| **多标签页共享 localStorage 的会话身份判定**（按 REFRESH_TOKEN 判「被挤掉」） | `workers: 1` + `fullyParallel: false` 串行；同一账号的 spec 共享一份 storageState |
| **qiankun 微前端** | 子应用挂载在主应用 DOM 内可直接定位；子应用路由跳转可能触发主应用守卫重定向，用例开头统一回到目标页 |
| **运行产物散在项目根**（`test-results/`、`playwright-report/`） | 模板 config 把 `<test_dir>` 下每个含 spec 的一级目录变成一个 project，产物落各自 `<test_dir>/<模块>/test-results/`；HTML 报告固定在 `<e2e_root>/playwright-report/`（按次生成） |
| **reporter 里 `[项目名]` 不是 `[chromium]`** | 模块即 project 后项目名 = 模块目录名；老布局根级 spec 归 `[root]`。收集现场用 `find <e2e_root>/<test_dir> -path '*/test-results/*' -name error-context.md` |
| **每次运行开始清空所有 project 的 `test-results/`**（含本次没跑的模块） | Playwright 固有行为，产物是瞬时调试材料；要留档就跑完立刻复制或 `--output <dir>` |
| **`devices['Desktop Chrome']` 在 project 层 spread 会覆盖顶层 `use.viewport`** | 只跑 chromium 时不要 spread `devices`，顶层 `use` 写 `browserName: 'chromium'` + `viewport` 即可 |
| **用 user 级 `npx playwright run-test-mcp-server` 而不是项目级 `.mcp.json`**（任何布局；本插件 MCP 一律项目级） | user 级 cwd 是项目根、跟全局 playwright 版本走：子目录布局下没有 config，`browser_navigate` 报 `Must setup test`（`browser_*` 必须先 `*_setup_page`，setup 依赖 config 的 project / testDir），`test_list` / `test_run` 扫到整仓 vitest spec 且全局 / 本地两份 `@playwright/test` 报 `did not expect test.use()`（0 tests，`--config` 也救不了）；根布局下能跑但版本与项目锁的不一致。统一用 init 生成的项目级 `.mcp.json`（`node <e2e_root>/node_modules/@playwright/test/cli.js run-test-mcp-server --config <e2e_root>/playwright.config.ts`，入库共享）；本机已有的同名 user 级注册删掉（`claude mcp remove playwright-test -s user`）；可用性以 e2e_root 下 `test_list` 列出测试为准 |
| **代理在 MCP 浏览器里用 `browser_type` 输账号密码登录** | 密码进工具调用参数 / transcript。登录态由主会话跑 auth spec 刷新（Pre-flight 第 3 条），代理用 `browser_set_storage_state` **只传文件路径**加载 `<e2e_root>/<login.storage_state>`（1.1.0 路径含 `<DB>`：按当前 `E2E_DB_DATABASE`——留空取 `db_verify.default`——替换成 `test` / `preprod`）；缺失 / 过期 → 停下让主会话刷新（healer 有 Bash，可自己跑 auth spec） |
| **切了库登录态还是另一个库的**（`E2E_DB_DATABASE=preprod` 但 `.auth/preprod/` 没文件） | 1.1.0 登录态按库分目录：切库后先 `E2E_DB_DATABASE=preprod npm run e2e -- auth` 落该库登录态，再跑业务；账号 / 登录态 / DB 三者由同一个 `E2E_DB_DATABASE` 对准，别只改 DB 连接 |
| **tsc 校验报 `Cannot find name 'process'` / `Cannot find module 'node:fs'`**（fixture 用到 `process` / `__dirname` / `node:fs`） | e2e 工程 devDependencies 补 `@types/node` + `typescript`（init 已生成；`npx tsc` 缺 typescript 会去下载） |
| **`npm exec -- playwright test --list` 在 Node 14 下只报语法错误** | `pree2e` 守卫只挂 `npm run`，不覆盖 `npm exec` / `npx`；先切 Node ≥18（`cd e2e && nvm use`，e2e 有 `.nvmrc`） |
| **全新机器没有全局 playwright** | `@playwright/test` 取 `npm view` latest 并下载浏览器（国内 `PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright`）；user 级 MCP 的 `npx playwright` 会自动拉 latest（npm ≥7 非交互不卡提示），与项目版本可能不一致 → `npm i -g playwright@<项目同版本>`（不装浏览器），或直接用 e2e_root 下的项目级 `.mcp.json` |
| **`.env.e2e.local` 的值加引号 / 行内注释** | 读取器按 `=` 之后整行取值：`E2E_HEADLESS=1 # x` ≠ `1`；值不加引号、不写行内注释 |

## 通用环境与数据层（跨项目实测，与业务无关）

| 陷阱 | 修法 |
|------|------|
| **构建期 `.env` 被部署侧运行时配置覆盖**（如运行时 `config.js` 挂 `window.__ENV__`），按构建值断言 URL / 功能开关会错；前端资源域与 API 域可能不同 | 以目标环境**实际生效值**为准探测，不只读构建 env；mock route / 接口断言按实际 API 域匹配，不按资源域 |
| **同一功能在不同环境因开关不同而 UI 分叉**（测试环境开启旧入口、生产关闭） | 按目标环境探测开关状态后写分叉用例，差异按 R2 回问用户，不按单环境写死断言 |
| **验证码前后端开关不一致**：前端弹滑块/验证码，后端却关闭校验（或相反）；额外步骤若在点击「登录」之后才触发，放在 submit 之后会漏 | 决策树：① 探测后端校验开关 → 关闭时用 `page.route` 放行校验接口并返回该接口真实响应包装（注意可能是裸业务响应而非统一 `CommonResult`）；② 后端开启校验 → 做真实识别（滑块底图 + 拼块模板匹配缺口，按人手节奏拖动）；③ 弹窗式额外步骤放在 submit 前/后按实际触发点处理，登录 fixture 的 `extraLoginSteps()` 承接实现 |
| **多租户登录只填租户名称**：后端按名称换取 tenantId，后续所有 API 带 `tenant-id` 头，storageState 另缓存 tenantId；切库 / 切租户时缓存与账号易不一致 | 按「按名称换 tenantId → 请求头携带 → storageState 缓存」链路核对；切库或切租户时连同登录态一起刷新，再跑 auth spec |
| **登录页有「用户名 / 手机号」等多个 tab，隐藏 tab 的表单 DOM 仍在** | 输入框 / 按钮定位器加 `:visible` 只取当前可见那份，否则 strict mode violation |
| **DB 状态列混合存储**：同一张表里有的状态列存 Integer 数字码、有的存 String 枚举名；DATE/DATETIME 以字符串返回 | 生成 DB 断言前先看对应 DO / 实体字段类型，不统一按枚举名或数字码；日期按字符串比较；DB 断言必须带 `tenant_id` + `deleted` 过滤 |
| **i18n 默认语言由 localStorage / store 决定、不跟浏览器语言**，中文 placeholder / 文案在 Playwright 默认 `en-US` 下仍有效；`localStorage.clear()` 后 reload 也回到默认语言 | 中文定位器可直接用，无需强行设置 `locale: 'zh-CN'`；清空存储后断言文案按应用默认语言 |
| **19 位 BIGINT 经 JS Number 丢精度**；mysql2 `execute` 会缓存首次绑定参数类型，`query` 与 `execute` 混用时同一 SQL 先数字后字符串会匹配 0 行；并发同秒写入的流水 / 余额链按业务时间排序会出现伪断点 | SQL 对 BIGINT 列用 `CAST(id AS CHAR)`；受控写统一用参数化 `query`（避免类型缓存）；并发同秒写入按雪花 / 自增 `id` 排序核对余额链 |

## 常用命令

路径与包管理器按项目 config：`<PKG>`（npm → `npm exec --`，pnpm → `pnpm exec`，默认 pnpm）、`<e2e_root>`（默认 `.`）、`<test_dir>`（相对 e2e_root，默认 `tests/e2e`）。**所有命令在 e2e_root 下执行**。

```bash
# 全量（有头，用户可观览）
cd <e2e_root> && <PKG> playwright test <test_dir>/<模块> --reporter=line
# 单用例
cd <e2e_root> && <PKG> playwright test <test_dir>/<模块>/xxx.spec.ts -g "用例名" --reporter=line
# 类型检查（spec 文件；在 e2e_root 下才能解析 @playwright/test 类型）
cd <e2e_root> && npx tsc --noEmit --skipLibCheck --target es2022 --module esnext --moduleResolution bundler --lib es2022,dom <test_dir>/<模块>/*.spec.ts
# 重新登录落盘（先删 <e2e_root>/<login.storage_state>；路径含 <DB> 的按当前库替换）
cd <e2e_root> && <PKG> playwright test <test_dir>/auth --reporter=line
# 失败现场
find <e2e_root>/<test_dir> -path '*/test-results/*' -name error-context.md
```
