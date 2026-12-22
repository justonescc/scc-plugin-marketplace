# <project> E2E（wl-e2e）

> 由 `/wl-e2e:init` 于 <date> 生成（插件 <version>）。这是 e2e 目录的说明书——不知道某个文件是干什么的、该改哪个，先看这里。
> 入库状态：<入库状态>。

## 你只需要碰这 3 处

| 要做的事 | 唯一入口 | 说明 |
|---|---|---|
| 填 / 改账号、租户、目标库、Web 地址 | `.env.e2e.local` | 已 gitignore。加角色 = config `login.accounts[]` 加项 + 这里加 `E2E_<DB>_<NAME>_*` + 重跑 `npm run e2e -- auth`，不用重跑 init |
| 看 / 审测试计划与用例、导云效 | `<模块>/docs/` | `test.plan.md`（计划）、`test.cases.md`（用例清单）、`test.cases.yunxiao.xlsx`（云效导入版）、`linkage.map.md`（联动图） |
| 看执行结果 | `<模块>/reports/` | 每次运行一份 `<yyyyMMdd-HHmm>-<test\|regress>.md`，不覆盖 |

其余文件都是机器用的，正常不用动（见下表）。

## 目录说明

| 文件 / 目录 | 作用 | 谁维护 | 入库 |
|---|---|---|---|
| `.claude/playwright-test.config.yaml` | 插件项目配置：登录链路、角色、目标库、项目陷阱、用户规则 | 人（改路径 / 加角色直接编辑它，无需重新 init） | 是 |
| `.env.e2e.local` | 凭据实值：地址、账号、DB 连接 | 人 | **否**（gitignore） |
| `package.json` / `package-lock.json` | 独立 npm 工程（`@playwright/test` / `mysql2` / `yaml`） | init / npm | 是 |
| `playwright.config.ts` | Playwright 配置：模块即 project、单浏览器、按角色注入登录态 | init 生成 | 是 |
| `tsconfig.json` / `.nvmrc` | IDE 类型提示 / Node 版本锚点（`cd` 进来 `nvm use`） | init 生成 | 是 |
| `.mcp.json` | Claude Code 项目级 `playwright-test` MCP 注册——**Claude Code 必须从本目录启动**，从 git 根启动没有它 | init 生成 | 是 |
| `.gitignore` | 挡 `.env.e2e.local` / `.auth/` / `test-results/` / `playwright-report/` | init 生成 | 是 |
| `fixtures/auth.ts` | 登录 fixture（本地直登或 SSO，含验证码处理） | init 生成；项目特有改造时改 | 是 |
| `fixtures/session.ts` | 共享浏览器会话：一角色一窗口、用例间复用；**业务 spec 从这里导 `test` / `expect`** | init 生成 | 是 |
| `fixtures/roles.ts` | 运行期从 config 读角色清单，按 `E2E_DB_DATABASE` 替换 `<DB>` | init 生成 | 是 |
| `fixtures/db.ts` | DB 只读查询助手（多租户强制 `tenant_id` 过滤，只读） | init 生成 | 是 |
| `auth/login.spec.ts` | 首次登录落盘 + 冒烟（每角色落 `.auth/<DB>/<ROLE>.json`） | init 生成 | 是 |
| `auth/db.spec.ts` | DB 连通冒烟（不开浏览器） | init 生成 | 是 |
| `.auth/` | 登录态（storageState），由 `auth/login.spec.ts` 落盘，约 30 分钟过期 | 机器 | **否** |
| `<模块>/` | 业务模块：spec 在根、`docs/` 设计资产、`reports/` 执行记录、`test-results/` 瞬时产物 | e2e-test-pipeline | docs / reports / spec 是；test-results 否 |
| `node_modules/` | 依赖 | npm | 否 |
| `playwright-report/` | Playwright HTML 报告（每次运行覆盖） | 机器 | 否 |

## 模块目录布局（由 e2e-test-pipeline 产出）

```
<模块>/
├── docs/                测试模式造出的设计资产：linkage.map.md / test.plan.md / test.cases.md / test.cases.yunxiao.xlsx
├── reports/             两模式跑出的执行记录：<yyyyMMdd-HHmm>-<test|regress>.md，每次新建不覆盖
├── NN-<page>.spec.ts    代码留在模块根（含 _helpers.ts）
└── test-results/        Playwright 瞬时产物（每次运行清空）
```

回归与测试两模式**共用同一批 spec**：测试模式「造资产」（docs + spec），回归模式「跑资产」（只出 reports）。

## 常用命令（在本目录下执行）

```bash
cd <R>                                       # e2e_root
nvm use                                      # 按 .nvmrc
vim .env.e2e.local                           # 核对凭据 / 地址（Web 地址唯一来源就是这里）

npm run e2e -- auth --reporter=line          # 首次登录落盘（每角色）+ DB 连通；同时就是冒烟
npm run e2e -- <模块> --reporter=line        # 跑一个业务模块
npm run e2e -- <模块> -g "TC-01"             # 只跑标题匹配的用例
E2E_DB_DATABASE=preprod npm run e2e -- auth  # 切到预发布库那套（账号 + 登录态 + DB 一起切），切完再跑业务
npm run e2e:report                           # 看 HTML 报告
```

agent 等价写法：`npm exec -- playwright test <模块> --reporter=line`（npm 必须带 `--`，否则参数被 npm 吞掉）。

## 入库说明

<入库说明>
