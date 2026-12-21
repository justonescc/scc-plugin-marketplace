# scc-plugin-marketplace

个人 Claude Code 插件市场（Private）。当前提供 **wl-e2e**（Playwright E2E 测试流水线）与 **wechat-publisher**（公众号自动写稿发布）。

## 插件：wl-e2e

从 ERP 项目 E2E 实战沉淀的四代理流水线：**Linkage Miner → Planner → Generator → Healer**，
严格串行、每阶段三轮检查、防停滞纪律。核心理念：以源码与后端代码为事实来源（MUST-RECORD）、
关联需求双来源（PRD 的 REQ 优先 + 后端联动 LINK 补充，全部进 Coverage Matrix）、
反绿化纪律（禁 skip/fixme/BLOCKED 糊弄）、联动双验证（API OR DB 任一过即过）。

### 内容

| 类型 | 名称 | 用途 |
|------|------|------|
| skill | `wl-e2e:e2e-test-pipeline` | 主入口：跑现有测试（不修）/ 跑现有+Heal / 生成新测试 三模式 |
| command | `/wl-e2e:init` | 项目初始化：探测本机环境 + 项目结构 → 生成 config / fixture / .mcp.json → 安装验证 → 冒烟指引（全新电脑逐步兜底） |
| agent | `wl-e2e:playwright-linkage-miner` | Phase 0：PRD + 后端代码挖跨模块联动，产 linkage.map.md |
| agent | `wl-e2e:playwright-test-planner` | Phase 1：测试计划 + Coverage Matrix |
| agent | `wl-e2e:playwright-test-generator` | Phase 2：生成 spec（含跨模块联动形态 C） |
| agent | `wl-e2e:playwright-test-healer` | Phase 3：修复失败用例（不弱化断言） |

### 安装

**A. 全新电脑（啥都没有）——按顺序 5 步：**

```bash
# 1. Node ≥18（Claude Code 与 Playwright 都要求；前端锁 Node 14 的项目也只在 e2e 子目录用 20）
nvm install 20 && nvm use 20 && node -v          # 无 nvm：brew install node@20

# 2. 插件（对仓库有读权限的账号；GitHub 访问需代理时先开）。在 Claude Code 里：
/plugin marketplace add justonescc/scc-plugin-marketplace
/plugin install wl-e2e@scc-plugin-marketplace

# 3. 不需要全局 playwright：MCP 默认项目级，用 e2e 工程里锁定的 @playwright/test 启动（有全局的只作 init 锁版本的提示来源）

# 4. 在业务项目里初始化（探测本机环境 + 项目结构，缺什么生成什么，已有文件不覆盖）
/wl-e2e:init
#    两种布局都会生成项目级 .mcp.json 并 npm install + 验证；
#    需要下载浏览器时国内先 export PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright

# 5. 重启 Claude Code（子目录布局需批准项目 MCP；user 级 MCP 也是重启后加载）
```

**B. MCP 注册——默认项目级，不用手动注册**

`/wl-e2e:init` 会在**项目根**生成 `.mcp.json`（两种布局都是，随仓库入库，同事 clone 即可用），用 e2e 工程里锁定的本地 playwright 启动：

```json
{ "mcpServers": { "playwright-test": { "command": "node",
    "args": ["e2e/node_modules/@playwright/test/cli.js", "run-test-mcp-server", "--config", "e2e/playwright.config.ts"] } } }
```

（项目根布局路径为 `node_modules/@playwright/test/cli.js` + `playwright.config.ts`。）重启 Claude Code 时批准该项目 MCP 即可。

**不要用 user 级 `claude mcp add ... npx playwright run-test-mcp-server`**：它的 cwd 是项目根、跟全局 playwright 版本走——子目录布局下没有 config，代理的 `browser_*` 必须先 `*_setup_page`（依赖 config），实测 `browser_navigate` 直接报 `Must setup test`，`test_list` / `test_run` 扫到整仓其它 spec 并报 `did not expect test.use()`（0 tests），`--config` 也救不了；根布局下能跑但版本与项目锁的不一致。本机以前注册过 user 级同名 MCP 的，删掉它：`claude mcp remove playwright-test -s user`。

MCP 名字必须叫 `playwright-test`（四个 agent 的 `tools:` 按 `mcp__playwright-test__*` 引用），是 Playwright Test 自带的 `run-test-mcp-server`，**不是** `@playwright/mcp`（官方 playwright 插件替代不了，没有 `generator_*` / `planner_*` 工具）。

`/wl-e2e:init` 生成 `.claude/playwright-test.config.yaml`（路径 / 登录 / 环境探查等全部外置，**每个项目独立可定制**）、`.env.e2e.local` 骨架（凭据，gitignore）、登录 fixture 与 login spec、`playwright.config.ts`、`tsconfig.json`，并在 e2e_root 下 `npm install` + `playwright test --list` 验证可编译；汇总会列出这台机器还剩哪些手动步骤。

### 前置依赖（项目侧）

- 被测环境可达（本地 dev server / 后端已起，或 `.env.e2e.local` 指向 SIT）；浏览器：init 探测本机缓存，缺失才下载（国内给镜像）
- 多租户/有权限体系的项目：一个**测试专用低权限账号**（联动用例的 DB 分支正是为无查询权限场景设计的）
- DB 直查默认开启（1.0.0）：init 从后端 yaml 预填测试库 / 预发布库连接到 `.env.e2e.local`（推荐只读账号；本机需在数据库白名单内）
- 需要看浏览器操作过程：`headless: false`（有头）是流水线默认约定

### 配置与版本演进

- **配置三层**：会话内覆盖 > 项目 `.claude/playwright-test.config.yaml` > 插件默认（`references/config-defaults.yaml`）。字段说明见插件 `references/config-schema.md`
- **项目专属陷阱**：写进 config 的 `traps_extra`，与插件内置 `known-traps.md` 一并生效；跑绿后沉淀回插件（提 PR + 更新 CHANGELOG）
- **版本**：插件版本见 `plugins/wl-e2e/.claude-plugin/plugin.json`；每个版本改动记录在 `plugins/wl-e2e/CHANGELOG.md`；tag 命名 `wl-e2e-v*`
- **1.0.x 要点**（2026-12-21）：多角色登录（`login.accounts[]`，运行期由 `fixtures/roles.ts` 读 config，一角色一窗口，`pages('<ROLE>')`；init 默认单角色、加角色不用重跑 init）；整次运行一个浏览器（业务 spec 从 `fixtures/session.ts` 导入 `test`）；DB 直查默认开启（`fixtures/db.ts`，凭据只在 `.env.e2e.local`）；数据保留不清理（seed 带 `e2e{MMdd-HHmm}-` 前缀）；流水线先问「回归 / 测试」；init 固定 `e2e/` 独立子目录、只问目标环境（扫项目代码给选项，默认测试环境）与 DB 库；e2e 目录可暂不入库（`.git/info/exclude`）

## 插件：wechat-publisher

微信公众号自动写稿与发布一条龙：**按账号定位写稿 → 违禁词自检 → Markdown 转公众号内联样式 HTML →
Playwright 有头浏览器写入公众号后台草稿箱**。群发永远由用户人工点击，脚本绝不自动群发。

### 安装

```bash
/plugin install wechat-publisher@scc-plugin-marketplace
```

装完先装一次 npm 依赖（在插件缓存目录的 `skills/wechat-publisher/` 下）：

```bash
cd ~/.claude/plugins/cache/scc-plugin-marketplace/wechat-publisher/*/skills/wechat-publisher
npm install --registry=https://registry.npmmirror.com
```

### 设计要点

- **运行状态外置**：账号定位（`profile.yaml`）、公众号登录态（`mp-storage.json`）、草稿与截图全在
  `~/.wechat-publisher/`，插件升级/重装不丢状态、不用重新扫码
- **静态资产随插件走**：违禁词表（`config/banned_words.txt`）与配置模板（`profile.yaml.example`）
  在插件内，改词表改模板提 PR 沉淀回本仓库
- Playwright 锁 `1.60.0`，复用本机 chromium 缓存，零浏览器下载

## 仓库结构

```
.claude-plugin/marketplace.json         # 市场清单（后续新插件按 plugins/<name>/ 平铺）
plugins/wl-e2e/                         # wl-e2e 插件本体
  .claude-plugin/plugin.json
  agents/  commands/  skills/  references/
plugins/wechat-publisher/               # wechat-publisher 插件本体
  .claude-plugin/plugin.json
  skills/wechat-publisher/              # SKILL.md + scripts + config（运行状态外置 ~/.wechat-publisher）
```
