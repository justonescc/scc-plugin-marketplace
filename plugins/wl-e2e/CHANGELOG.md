# Changelog — wl-e2e

本插件遵循语义化版本：`MAJOR.MINOR.PATCH`。每个版本发布时打 tag `wl-e2e-v<version>`。

## [1.2.5] — 2026-12-28（项目沉淀整体规则回灌 + 通用 xlsx 生成校验脚本）

含 1.2.4 的 2026-12-28 累积补丁（R7、插件级全局强制原则、五类覆盖与固定三轮、`E2E_RUN_ROUNDS`）。升级版本号以便已安装 1.2.4 的同事触发插件缓存更新。

- **项目沉淀回灌（整体规则层，仅跨项目通用规则；2026-12-28）**：从实际应用项目提炼并同步到插件——① 新增通用脚本 `skills/yunxiao-import-cases/scripts/gen_cases_xlsx.py`（从 `docs/test.cases.md` 生成 12 列 xlsx + 标题/步骤/目录全量校验，映射读项目 config 的 `yunxiao.case_dirs`，支持 `--check-only`），同步 `SKILL.md`、`yunxiao-import-cases/SKILL.md`、`config-defaults.yaml` / `config-schema.md`、`commands/init.md`（汇总提示按系统菜单补齐 `yunxiao.case_dirs`）；② 反空壳 / 断言密度自检（`expect` 数 ≥ 步骤数 − 1，禁枚举全集 `toContain` / truthy / void 丢弃）与受控 DB 造数纪律（授权闸门 + 库白名单 + 参数化写 + `afterEach`/`finally` 复原 + 基线防污染 + 前后差值断言），写入 `SKILL.md`、Generator、Healer；③ 多 project 执行范围纪律（显式 `--project` / `-g`，禁止根目录裸跑）；④ 补齐 R4 用例编写细则（前置排序与可识别值、一步一动作、角色与 API/DB 前缀、预期逐行与阻断三要素）；⑤ 环境/运行时差异探测与分叉规则（运行时配置覆盖、环境开关、验证码前后端决策树、多租户 tenantId 链路）；⑥ `known-traps.md` 新增「通用环境与数据层」节（隐藏 tab `:visible`、DB 混合状态列与日期字符串、i18n 默认语言、BIGINT `CAST AS CHAR` / mysql2 参数类型缓存 / 并发同秒按 id 排序）。项目专属页面映射、账号、库名与业务事实未入插件。

## [1.2.4] — 2026-12-22（增量轮次补两处：三方对照代码为主、既有用例三选一处置）

来源：用户确认 1.2.2 的规则时指出两点期望——重新对比 PRD 应该是"检查最新 PRD **和代码逻辑（代码为主）**"再更新计划 / 用例；改了需求"可能要删了重建、也可能新增、也可能移除功能"。核对原文：第 1 步只写了"新旧 PRD 全文重读 + 对照 linkage.map.md"，「以源码为准」只在 Phase 1 Planner 的提示词要素里，**增量节没有明说三方对照、代码为主**；第 2 步只写了"变更就地改保留编号"，**没写什么时候该废弃旧编号另起新编号、功能移除怎么处理**。

### 变更

- **第 1 步改为「全量 diff——三方对照，代码为主」**：新 PRD ↔ 既有用例（旧 PRD 的落地）↔ 当前代码（前端 `views` + 后端 Service + `linkage.map.md`），不是只拿新旧 PRD 互比；PRD 与代码冲突**以代码为准**写用例，冲突点按 R2「扫描即询问」列给用户（PRD 改了代码没跟上 = 开发缺口，不臆造）；既有用例**每一条**都拿当前代码重核定位器 / 状态值 / 接口，不只核 PRD 动了的部分。
- **第 2 步既有用例三选一处置**：① **就地改**（默认）——测什么没变，只是步骤 / 预期 / 定位器 / 状态值变 → 保留编号、状态 ⬜ 待重跑，云效 update 按编号重建可追溯；② **废弃 + 新建**——测什么变了（需求改成另一件事，同一编号承载不了新含义）→ 旧编号行保留标 `⛔ 废弃（原因：需求变更为 X）`、spec `test()` 移除，新含义用新编号进主表，轮次记录三列各记一笔；③ **移除功能** → 该功能下所有用例 `⛔ 废弃（原因：功能已移除）`、`test()` 全部移除、Coverage Matrix 该 REQ 标「已移除（第 N 轮）」。废弃行一律不删、编号不复用。
- 同步：planner agent「Incremental rounds」段、Common Mistakes 新增一行、铁建投项目 config R5 ①②。

### 2026-12-28 补丁（1.2.4 内累积，未升版本号）

- 新增 R7「PRD 严格对应 + 禁止主动降级与断言放松 + 至少 1 条全链路用例」硬红线（起因：supplier-fee 模块主动标 LINK-06 为 E2E-N/A、造账单 API 500 后复用存量单据并放松为自证断言）。
- 把项目级 `rules_extra` R1–R7 整合为**插件级全局强制原则**，写入 `e2e-test-pipeline/SKILL.md` 与四个 `agents/*.md`（Linkage Miner / Planner / Generator / Healer），并在 `config-defaults.yaml` 头部声明：对 `/wl-e2e:init` 初始化的所有项目自动生效，项目 config 的 `rules_extra` 只允许补充或加严，不得豁免、弱化或改写。
- **轮次口径调整（用户裁决）**：计划阶段（探索 PRD + 代码）**固定 3 轮、不可配**，覆盖度升级为「五类」——功能能跑通 / 算得对 / 拦得住或不 / 边界和空态对不对 / 完整流程，逐轮修完再进下一轮；**代码执行与修复验证的全量轮次改为配置项 `E2E_RUN_ROUNDS`**（放在 `env-local-template.env` 中与 `E2E_HEADLESS` 同处的「可选：环境覆盖」段，默认 1，设 3 恢复三轮全量）。同步 `SKILL.md`（Overview、计划三轮检查、代码检查、执行验证、Common Mistakes、Red Flags、description）、`agents/playwright-test-planner.md`、`commands/init.md`、`references/env-local-template.env`。起因：supplier-fee 首轮按页面按钮只产出 38 条功能骨架用例，三轮全量 PRD+代码检查后补出 26 条计算口径 / 拦截 / 边界空态用例。

## [1.2.3] — 2026-12-22（云效「目录」列机械规则：跟标题第一段走，跨页面进 `<模块>-跨模块`）

来源：铁建投 xlsx 的 46 条跨页面用例（EN / DB / DT / XT / FR）目录列全部兜底成 `招标中心|项目管理`——云效里按菜单筛"项目管理"多出 46 条不相干的、筛"定标管理"找不到定标作废用例。用户裁决方案 B：**按标题第一段归主页面，真正跨页面的进新目录**；规则写进 `yunxiao-import-cases` skill。

### 变更

- **`yunxiao-import-cases/SKILL.md` §3 重写**：§3.1 目录映射表（页面名 → `<中心>|<页面>`；模块层名 招投标详情 / 全链路 / 列表 / 库表 / 页面 或 `A/B` 双页面 → `招标中心|招投标-跨模块`；跨页面不许塞单页面目录兜底；新页面先查系统菜单）；§3.2 导入前校验一行命令（目录 ∈ 映射表、与标题第一段一致、不允许全部同一目录），步骤 3 加「跑 §3.2 校验」；§3.3 原目录处理说明补「跨模块目录首次导入自动建」。
- **`e2e-test-pipeline/SKILL.md` 云效模板第 3 条**：目录由标题第一段机械决定，生成 xlsx 后、导入前都跑校验；指向导入 skill §3.1 / §3.2。
- 铁建投项目 config R4 ③ 同步；xlsx 27 条目录已改（TC-26 与 EN-03 / EN-04 / DB-01 / DT-01 / 02 / 03 / 11 / 12 / XT-01 / 02 / 08 共 12 条进 `招标中心|招投标-跨模块`，其余按主页面归档），校验命令回「目录不合规: 无」。

## [1.2.2] — 2026-12-22（增量轮次：重新对比 PRD 一律原地合并进同一份 plan / cases）

来源：铁建投第二轮「补充 6 份 PRD」时，用户原话是「只补文档」，代理理解成另写一份补充材料——`test.cases.md` 另开「## 补充用例」章节 + 6 张子表，`test.plan.md` 映射表停在 27 行、只给 Coverage Matrix 加了 6 行，执行准备里写着「按 test.cases.md 第二节生成」，第一轮标的 LINK-02 / 05 / 07 N/A 后来被 XT-05 / 04 / 06 覆盖却没收回。根因：插件只对 `linkage.map.md` 有「增量更新」规则（Pre-flight 6），对 plan / cases 没有任何"新一轮必须原地合并"的约束。用户裁决：**不管几次检查需求都要汇总在一起**。

### 变更

- **SKILL 新增「增量轮次」节（强制）**：触发词「重新对比 PRD / 又补了 N 份 / PRD 改了 / 再检查一遍需求」，**「只补文档」也走本规则**。六步：全量 diff（新增 / 变更 / 废弃 REQ + LINK）→ 同一张表原地合并（续编号追加行、变更就地改并标 ⬜ 待重跑、废弃保留标 ⛔ 并从 spec 移除）→ 头部「轮次记录」表加一行 → Coverage Matrix 原地收口（覆盖早先 N/A）→ xlsx 全量重生成 + 标题校验 → 完成判据（cases 主表行数 == plan 映射表行数 == xlsx 行数，每个编号进 Matrix，spec 标题逐字一致）。禁止另开补充章节 / 子表 / 平行文件、只更新 Matrix 不补映射表。模式选择表「测试」加第 ④ 分支；Pre-flight 6 加指引；Common Mistakes / Red Flags 同步。
- **planner agent** 同步「Incremental rounds (mandatory)」段。
- 铁建投项目 config `rules_extra` 加 **R5**；两份文档已按本规则合并：`test.cases.md` 变为唯一主表 73 行（行内容零丢失）+ 轮次记录；`test.plan.md` 映射表补齐 46 行（标题取自 cases.md、难度 / 依赖以「—」占位）+ 轮次记录 + Coverage Matrix 收口（LINK-02 → XT-05、LINK-05 → XT-04、LINK-07 → XT-06、跨租户越权 → DB-02 / XT-02）。

## [1.2.1] — 2026-12-22（用例标题三段式，标题唯一真源 cases.md）

来源：铁建投 73 条用例标题**中位 9 字、29 条 ≤8 字**（`项目审核` / `项目开始` / `去投标代入` 只有名词没有场景）；旧规则只写「简洁说明功能」，planner 更只有一句 "Clear, descriptive title"，无结构约束。同时发现标题漂移：spec 的 `test()` 标题带括号细节（`TC-04 项目审核（UI 按钮）`）而 cases.md 是短版，plan 总表 13 处与 cases.md 不一致。用户在三个方案（A 三段式 / B 全路径含中心 / C 行为句）中选 **A**，第三段场景或预期均可、长度不限。

### 变更

- **标题三段式 `<页面>-<功能>-<场景或预期>`（强制）**：半角 `-` 恰好两个、段内无 `-`；第一段取系统菜单名（与云效「目录」列末级一致），跨页面用例写模块层名（招投标详情 / 全链路 / 列表 / 库表）或 `页面A/页面B`；第二段操作或区域；第三段条件或预期（状态词用字典 label，多角色带角色）。**禁止**裸名词、`+` 号合并两步、以「测试」结尾、括号补充。长度不限。
- **标题唯一真源 = `docs/test.cases.md` 用例名称**（= xlsx 标题）：plan 总表标题列、spec `test()` 标题逐字 = `TC-xx <用例名称>`（参数化 `TC-xx <参数值> <第三段>`），generator / healer 不得加括号细节——LINK 编号进 plan 的 Covers 列，场景细节进第三段。
- **xlsx 生成后标题校验**：SKILL 内置一行命令（恰好两个 `-`、不以「测试」结尾、不含 `+` 与 `（`），不过关回 plan 改标题再重生成。
- 同步位置：`SKILL.md` 云效模板第 2 条 + 计划三轮检查第 1 项 + Phase 2 标题逐字 + Common Mistakes / Red Flags；`playwright-test-planner.md` 用例块标题规则 + Forbidden patterns；`playwright-test-generator.md` / `playwright-test-healer.md` 标题逐字与改题流程。
- 铁建投项目 config `rules_extra` R4 ② 同步；73 条标题已按新格式回改（cases.md / xlsx / plan 总表 / spec），见项目 `docs/test.cases.md`。

## [1.2.0] — 2026-12-22（模块目录分层 docs/ + reports/，回归也落盘，init 生成 README）

来源：铁建投首次跑完完整流水线后用户盘点 `e2e/` 目录——init 产出 15 个文件「看着很多」，模块目录里 12 个 spec、4 份文档、1 份报告、1 个运行产物目录平铺在一起分不清「计划 / 用例 / 代码」；且流水线的「回归 / 测试」两模式产物混在同一层。用户裁决（2026-12-22）：**init 不砍文件、加 README 让目录自解释**（auth 两个 spec 不合并）；**模块内 `docs/` + `reports/` 分层**（模块自包含，不另起顶层平行树）；先改插件推 GitHub、再迁移项目。

### 变更

- **模块目录布局固定为四层（`<test_dir>/<模块>/`）**：`docs/` 放测试模式造出的设计资产（`linkage.map.md` / `test.plan.md` / `test.cases.md` / `test.cases.yunxiao.xlsx`）；`reports/` 放两种模式跑出的执行记录，文件名 `<yyyyMMdd-HHmm>-<test|regress>.md`，**每次新建不覆盖**（旧的单文件 `test.report.md` 已废弃）；spec 与 `_helpers.ts` **留在模块根**；`test-results/` 仍为 Playwright 瞬时产物。spec 不挪的理由：`playwright.config.ts` 的 `moduleProjects()` 只扫 `<test_dir>` 一级目录、`hasSpec` 递归判断，模块内加子目录不会变成新 project；`playwright test <模块>` 按路径过滤、tsc 的 `<模块>/*.spec.ts`、`outputDir` 都只认模块根——**Playwright 机制零改动**，插件只改文档 / 报告的落盘路径。
- **两模式共用同一批 spec，分的是 docs 与 reports**：测试模式「造资产」（docs + spec）、回归模式「跑资产」（只出 reports）。明确**不**按模式把 spec 复制成 `test/` + `regression/` 两份（改一处漏一处）。SKILL.md 新增「模块目录布局」段；扫描到旧布局（文档平铺在模块根）按「扫描即询问」回问是否迁移，不回退旧路径写入。
- **回归模式也落盘**：之前「终端输出即可」，现在与测试模式一样写 `reports/<ts>-regress.md`，终端同步输出同一内容。报告头部新增「前次」行指向 `reports/` 里上一份同模式报告（通过数），便于看趋势。测试模式「已有 spec」分支回写 `docs/test.cases.md` 状态后明确要求同步重生成 xlsx。
- **init 生成 `<e2e_root>/README.md`**（新模板 `references/README-template.md`，已有不覆盖）：开头「你只需要碰这 3 处」（`.env.e2e.local` / `<模块>/docs/` / `<模块>/reports/`），随后逐文件说明表（作用 / 谁维护 / 入库与否）、模块布局、常用命令、入库说明（按 Q8 二选一）。**文件数不减**——15 个里 7 个有工具硬约束（package / playwright.config / .mcp.json / config / env / gitignore）、4 个 fixture 是核心逻辑、2 个冒烟 spec 用户裁决不合并、tsconfig / .nvmrc 砍了只省 2 个文件却丢 IDE 提示与 nvm 便利；解决「看着多」靠自解释，不靠砍。init Step 5 汇总改为指向 README，不再在对话里重复整棵树。
- **路径同步**：`SKILL.md`（布局段 + Pre-flight 6 / Phase 0 / 步骤 2 / 报告模板 / Phase 1 + Common Mistakes 新增一行 + Red Flags）、`playwright-linkage-miner` / `playwright-test-planner` / `playwright-test-generator` / `playwright-test-healer` 四个 agent 的落盘与读取路径、`yunxiao-import-cases` 默认路径提示、`config-schema.md` 的 `frontend.test_dir` 说明、`playwright-config-template.ts` 注释。
- **Common Mistakes / Red Flags 新增**：设计文档写到模块根、报告覆盖写单文件、回归只打终端不留档 → 停下来按布局写。

### 迁移（已有项目）

以铁建投 `e2e/erp-tender/` 为例，全部是本地文件移动（`e2e/` 不入库时无 git 动作）：

```bash
cd <e2e_root>/<模块>
mkdir -p docs reports
mv linkage.map.md test.plan.md test.cases.md test.cases.yunxiao.xlsx docs/
mv test.report.md reports/<报告原标题日期>-<HHmm>-test.md   # 按报告内容日期命名，无则用文件 mtime
```

老项目重跑 `/wl-e2e:init` 只会补 `README.md`，其他文件按「已有不覆盖」跳过。

### 已验证

- 插件源码 `grep` 确认模块级文档路径全部带 `docs/`、报告路径全部带 `reports/`；`claude plugin validate` 通过。
- 铁建投迁移后 `playwright test --list` 仍列出 `erp-tender` 与 `auth` 两个 project、用例数不变（`docs/` / `reports/` 未被识别为新 project）。

## [1.1.2] — 2026-12-22（描述精简 + 文档修正）

来源：盘点插件目录时发现 `plugin.json` 的 description 已膨胀到 854 字——每版追加的规则都往里塞（`roles.ts` 读取方式、`<DB>` 占位符、env 变量名、`.mcp.json` 位置、Excel 12 列表头、带日期的追加说明），这些都是实现细节，在 `SKILL.md` / `init.md` / 本文件里已有完整版本，而 description 每次会话都进系统提示；`marketplace.json` 的描述还带着 `v1.1.1:` 版本前缀与「前端锁 Node 14」这类过时表述。

### 变更

- **`plugin.json` description 854 → 358 字**：只保留三个入口（`/wl-e2e:init` / `e2e-test-pipeline` / `yunxiao-import-cases`）、核心能力与触发词。删掉的细节全部已在 `SKILL.md`（负责人 `scc` L196、Excel 格式要求 L277、`<DB>` 切库 L20）、`init.md`（多租户 B14 L66）与本文件中。触发不受影响——三个入口靠各自 frontmatter 的 description，`plugin.json` 这段只做展示。
- **`marketplace.json` description 与 `plugin.json` 统一为同一份文本**：去掉 `v1.1.1:` 版本前缀（version 已有独立字段，写在描述里必漂移）、`<DB>` 占位符 / `.env.e2e.local` 等实现细节、「前端锁 Node 14」过时表述。此后改一处复制到另一处。
- **`SKILL.md` Common Mistakes 修正**：「导入云效的用例不符合模板格式」一条写「11 列」，与 R1 及同文件「表头（12 列，固定顺序）」矛盾，统一为 12。

### 已验证

- 两份 JSON 可解析；`claude plugin validate` 通过（警告均为既有项：`author` 缺失、无 LICENSE、无 icon、3 个 `.DS_Store` 未跟踪且已 ignore，与本次无关）。
- **为什么升版本号**：`claude plugin update wl-e2e` 按 `version` 字符串判断，不升版本号时回「already at the latest version (1.1.1)」、缓存不刷新（实测：改完 commit + push 后缓存仍停在 d1d9fed）。1.1.1 的两次「同日追加不升版本号」之所以生效，是因为它们随 d1d9fed 升 1.1.1 时一并带入缓存。**此后凡要让已安装副本拿到的改动，都必须升版本号**（或卸载重装）。

## [1.1.1] — 2026-12-21（同日追加规则，用户裁决）

> 以下为 1.1.1 发布后同日追加的强制规则，已写入 `skills/e2e-test-pipeline/SKILL.md`（Phase 1 章节与 Common Mistakes / Red Flags），并同步到项目 config `rules_extra` 与用户长期记忆；未升版本号（沿用当前安装）。

### 追加规则（铁建投招投标 E2E 实践）

- **R1 用例清单同步产出 Excel**：Phase 1 生成 `test.plan.md` 时必须同步产出 `test.cases.yunxiao.xlsx`——这是 e2e 内置功能，不是可选动作。旧 `test.cases.xlsx` 已废弃、不再生成。
- **R4 云效模板内置到规则**：模板不再引用外部样例文件名，直接固化在规则里。表头固定 12 列：`用例编号|标题|目录|负责人|前置条件|步骤描述|预期结果|关联需求|优先级|类型|标签|是否通过`。格式：编号与清单一致；标题简洁、不强制以「测试」结尾；目录与系统菜单一致、半角 `|` 分隔；负责人默认 `scc`；前置 `1.` `2.` 编号且多租户写明租户+菜单+前置场景；步骤/预期 `【n】` 一一对应；关联需求/优先级/类型留空；标签迭代标识；是否通过同步执行状态。
- **扫描即询问（测试/回归两模式）**：凡扫描到差异、缺口或冲突（PRD 范围、凭据格式、accounts 为空、环境/DB 不可用等），必须先 AskUserQuestion 回问，不得自行假设或静默降级。
- **跨租户执行前确认账号与角色**：每次执行前必须问清本次用哪些账号、各自扮演什么角色、对应角色名/storageState，不得沿用上次分配或自行假定；确认后再核对 accounts 与 env、重跑 auth、执行。

## [1.1.1] — 2026-12-21

来源：铁建投项目 1.1.0 init 后冒烟挂 `page.goto: Download is starting`——init 的 B12 扫描把 OSS 桶直连域名当作 Web 入口写进 fixture 的硬编码兜底（`|| '<login.url>'` / `|| '<base_url>'`），而桶对 index.html 设了 `Content-Disposition: attachment` 强制下载。用户裁决：**Web 地址唯一来源是 `.env.e2e.local`，扫描值只作候选、可能不准，不写进代码兜底**。

### 变更

- **fixture / playwright.config 去掉地址硬编码兜底**：`auth-fixture-template.ts` / `auth-fixture-sso-template.ts` 的 `LOGIN_URL = process.env.E2E_LOGIN_URL || ''`（sso 的 `APP_ORIGIN` 空地址给占位 origin 防模块加载崩溃，`login()` 内仍先校验）；`session-fixture-template.ts` 的 `BASE_URL = process.env.E2E_BASE_URL || ''` 且 `loadLocalEnv()` 移到读取之前（原来算在前面，env 读不到）；`playwright-config-template.ts` 的 `baseURL: process.env.E2E_BASE_URL`。缺失即明确报错让用户去填 env，不再用可能不准的扫描值兜底。
- **env 模板地址段由注释改为生效值**：`E2E_BASE_URL=<base_url>` / `E2E_LOGIN_URL=<login.url>` 取消注释、填扫描候选，并附「扫描值可能不准，冒烟前请核对是不是浏览器实际访问的地址；OSS 桶直连带 `Content-Disposition: attachment` 会触发 `Download is starting`」注释。
- **config 的 `login.url` / `health_check.url` 改为 `${E2E_LOGIN_URL}` / `${E2E_BASE_URL}` 文档引用**（fixture / playwright.config 不读这两个字段）。
- **init.md 同步**：B12 标注扫描值只作候选、Q4 填 env 不写 config、Step 3 各模板不再替换地址占位符、Step 4 前置加「核对 Web 地址」（curl 探 `Content-Disposition`）、Step 5 新增「Web 地址来源与核对（必写）」段与手动步骤。
- **config-schema / config-defaults / SKILL / healer**：地址字段说明统一为「env 唯一来源、config 仅文档引用、扫描值需核对」。

### 迁移（已有项目）

已有项目已生成的 fixture 里仍带旧兜底，需按上一节项目侧改动手工去掉（或重新 init 时删除旧 fixture 让它按新模板生成）。已有 `.env.e2e.local` 若 `E2E_BASE_URL` / `E2E_LOGIN_URL` 是注释，取消注释并填浏览器实际访问的地址。

## [1.1.0] — 2026-12-21

来源：铁建投项目（双库 SIT：测试库 `tiejiantou_erp_sit` / 预发布库 `tiejiantou_erp_test`，运行期由 `restart-test.sh` 按 `DEPLOY_ENV` 切库）首次跑完 1.0.1 init 后，用户指出两处缺口：① 被测后端某一时刻只连一个库，`E2E_DB_DATABASE` 却只切 DB 直查，登录账号与登录态还是不分库的一份——切到预发布库时账号对不上；② init 没有「多租户 / 单租户」的独立判定，env 模板里 `E2E_TENANT=` 靠一句「非多租户项目删掉」手工处理。向后兼容：老 config 不含 `<DB>`、老 env 不变时行为与 1.0.x 完全一致，所以升 MINOR。

### 变更

- **凭据按目标库分套（`<DB>` 占位符）**：`login.tenant` / `login.username` / `login.password` / `login.storage_state` 与 `accounts[].*` 的值可含 `<DB>`，由 `fixtures/roles.ts` 运行期替换——`E2E_DB_DATABASE`（留空取 `db_verify.default`）→ `test` / `preprod`；**`${…}` 引用内替换为大写**拼 env 变量名（`${E2E_<DB>_USERNAME}` → `E2E_TEST_USERNAME` / `E2E_PREPROD_USERNAME`），**路径里替换为小写**拼登录态目录（`.auth/<DB>/storage_state.json` → `.auth/test/…` / `.auth/preprod/…`）。config 直读即所见，用户在 env 里填的名字与 config 一眼对得上。`roles.ts` 新增导出 `currentDb()`，`RoleList` 多一个 `db` 字段；`session.ts` 新增导出 `DB`；两个 auth fixture 模板的 `STORAGE_STATE_PATH` 挪到 `loadLocalEnv()` 之后按同样规则替换，不传参时的默认凭据也按库（`process.env[\`E2E_${DB_ENV}_USERNAME\`]`，新增占位符 `<db_verify.default>`）。**切库 = 账号 + 登录态 + DB 一起切**：`E2E_DB_DATABASE=preprod npm run e2e -- auth` 落 `.auth/preprod/`，`fixtures/db.ts` 的 `activeDbName()` 同口径。
- **init 探测多租户（新增 Step 1 B14 + config `project.multi_tenant`）**：三处取证——前端各 `.env*` 的 `VITE_APP_TENANT_ENABLE`（目标环境 profile 没覆盖就取 `.env` 基础层）、后端 `application*.yaml` 的租户开关（芋道系 `yudao.tenant.enable`）、登录页有无租户 / 企业名称字段。裁决：前端 true **或** 后端 true → 多租户；都 false 且登录页无字段 → 单租户；前后端矛盾 → **以目标环境前端构建值为准**（登录页渲不渲染租户字段由前端决定）并在 Step 2 加一题确认。落地：多租户 → `login.fields.tenant` 填定位器、`login.tenant: "${E2E_<DB>_TENANT}"`、env 两组凭据各带 `E2E_<DB>_TENANT=` 行、`db_verify.notes` 写「多租户表强制 tenant_id」；单租户 → 三处留空、env 不生成 TENANT 行（fixture `TENANT_INPUT=''` 自动跳过）。
- **env 模板按库两组**：`references/env-local-template.env` 登录段改为「测试库那组 `E2E_TEST_USERNAME` / `E2E_TEST_PASSWORD`」+「预发布库那组 `E2E_PREPROD_*`」（没探到预发布库的项目整段删除），TENANT 行用 `<tenant.line.test>` / `<tenant.line.preprod>` 占位由 init 按 B14 替换或删除；「加角色」示例改 `E2E_<DB>_<NAME>_*` / `.auth/<DB>/<NAME>.json`。
- **login spec 用例标题带库名**：「角色 DEFAULT（库 test）：登录并落盘 test/storage_state.json」，`-g "库 preprod"` 可只跑一个库；缺凭据的报错指明「检查 .env.e2e.local 的「test」那组」。
- **init.md 同步**：B12 候选表的租户开关改引 B14；Q5 改写为按库分套；Q6 选定 DB 同时决定 `<DB>` 默认替换值与默认用哪组凭据；Step 3 config / env / fixture 占位符（新增 `<db_verify.default>`、`<login.storage_state>` 保留字面 `<DB>`、单租户 `<login.fields.tenant>` 填 `''`）/ `--list` 预期标题 / 根布局；Step 4 切库命令与报错文案；Step 5 新增「多租户 / 角色与窗口」结论段、DB 段补「切完先重跑 auth」、收尾提醒「换目标库只改 `E2E_DB_DATABASE`，不用动 config」。
- **config-schema / config-defaults**：字段表加 `project.multi_tenant`；`login.*` 与 `accounts` 说明补 `<DB>`；新增「`<DB>` 占位符」小节（替换表、切库语义、向后兼容、只有测试库时的预期行为）；示例改为两组 env + 带 `<DB>` 的 config。
- **SKILL / agents / known-traps**：Pre-flight 第 3 条改「按角色 × 目标库」、刚切过 `E2E_DB_DATABASE` 也要重跑 auth；config 读取段补 `multi_tenant` 与 `<DB>`；generator / planner / healer 四处 `browser_set_storage_state` 路径说明补「`<DB>` 先按当前库替换」，healer config 字段列表补 `multi_tenant`；known-traps 多租户首字段改 `${E2E_<DB>_TENANT}` + 引 B14，新增「切了库登录态还是另一个库的」一条。

### 迁移（已有项目，如铁建投刚 init 的 1.0.1 形态）

1. config：`project` 加 `multi_tenant: <B14 结论>`；`login.tenant`（多租户）/ `username` / `password` 改成 `${E2E_<DB>_…}`；`storage_state` 改 `.auth/<DB>/storage_state.json`；`accounts` 如有也加 `<DB>`。
2. `.env.e2e.local`：登录段按库拆成 `E2E_TEST_*` / `E2E_PREPROD_*` 两组（单租户没有 TENANT 行），DB 段不动。
3. 重生成 `fixtures/roles.ts`（`references/roles-template.ts`，占位符 `<e2e_root.from_fixtures>`）与 `auth/login.spec.ts`（`references/login-spec-template.ts`）；两个 auth fixture 若要「不传参直接 `login(page)`」也按库取默认值，则按模板重生成（多一个占位符 `<db_verify.default>`）。
4. `npm exec -- tsc --noEmit` + `npm exec -- playwright test --list`，标题应出现「（库 test）」。老 config / 老 env 不改也照常工作（向后兼容），只是切库时账号不跟着切。

### 已验证

- 临时工程（复用 `@playwright/test@1.60.0` + `mysql2` + `yaml`）把 8 个 TS 模板（roles / session / auth local / auth sso / db / db-spec / login-spec / playwright.config）的占位符替换后 `tsc --noEmit` **零错误**；`claude plugin validate` 通过。
- 四组 config × 两个库跑 `playwright test --list` 与 `loadRoles()` 探针：A 单角色双库多租户 → 默认 `E2E_TEST_TENANT/USERNAME/PASSWORD` + `.auth/test/storage_state.json`，`E2E_DB_DATABASE=preprod` → 全部切到 `E2E_PREPROD_*` + `.auth/preprod/`，用例标题「角色 DEFAULT（…）（库 test|preprod）：登录并落盘 test|preprod/storage_state.json」；B 多角色双库 → `E2E_PREPROD_A_TENANT` / `.auth/preprod/A.json`，无租户角色 `tenant: null`；C 单租户只有测试库 → `tenant: null`，设 preprod 时解析成 `E2E_PREPROD_*`（运行时 spec 报缺变量，预期）；D 老 config 不含 `<DB>` → 原样 `E2E_TENANT` / `E2E_USERNAME` / `.auth/storage_state.json`（向后兼容）。
- env 模板 `<tenant.line.test>` / `<tenant.line.preprod>` 三种形态：多租户整行替换 → 两组各 3 行；单租户整行删除 → 两组各 2 行无残留占位；没预发布库删段 → 只剩 TEST 组。期间修掉一个真 bug：占位符曾与下一行 `E2E_TEST_USERNAME=` 写在同一行，替换后变成 `E2E_TEST_TENANT=E2E_TEST_USERNAME=`。
- 铁建投 `e2e/` 按「迁移」步骤升级后 `tsc --noEmit` + `--list`（见 1.1.0 迁移记录）。

## [1.0.1] — 2026-12-21

来源：1.0.0 发布后用户对 init 提问方式的收敛——「e2e_root 不用问、角色不用问（后续手动维护）、环境选项要来自扫项目代码、DB 只问测试库还是预发布库」。

### 变更

- **e2e_root 不再问**：固定独立子目录（已有 `e2e/` / `tests/e2e/` 带 package.json 则沿用，否则 `e2e/`）；Node 冲突 / 根 `.nvmrc` 的提示保留在汇总里。
- **角色不再问，运行期从 config 读**：init 默认单角色 `DEFAULT`（`login.accounts: []`），`.env.e2e.local` 生成 `E2E_TENANT / E2E_USERNAME / E2E_PASSWORD` 三行 + 「加角色」三步说明。新增 `references/roles-template.ts` → `fixtures/roles.ts`（`yaml` 解析 config，校验 name 格式、username / password 必须是 `${ENV}` 引用、name 不重复；accounts 为空时包装成 DEFAULT）；`session.ts` 的 `ROLES` / `DEFAULT_ROLE` 与 `login.spec.ts` 的角色循环改为运行期取自它，**加角色不用重跑 init**（改 config + `.env` 加值 + 重跑 `npm run e2e -- auth`）。package.json 模板加 `yaml`。注意事项：accounts 一旦非空，原单账号也要写进 `accounts[0]`，否则 DEFAULT 不再生效。
- **环境选项来自扫描**：init Step 1 B12 改为「环境候选扫描」——本地端口（`VITE_PORT` / `devServer.port`）、各 `.env.<profile>` 的 API 地址、部署文档里同族域名的 Web 入口、每个候选的 SSO / 验证码 / 租户开关与可达性，产出候选表；Step 2 「目标环境」直接用它做选项，**默认测试环境**，Web 地址探不到的让用户补。
- **DB 只问「测试环境库 / 预发布环境库」**：库名来自探测、不让用户填；只探到一个时预发布选项提示用 Other 填库名。
- 其余：config-schema / config-defaults / env 模板 / SKILL（Pre-flight 第 3 条改角色清单运行期解析）/ generator 的角色来源说明同步。

### 已验证

- 新模板与改后模板（roles / session / login-spec / db / db-spec / auth local / auth sso / playwright.config）占位符替换后 `tsc --noEmit` 零错误（临时装 `@playwright/test@1.60.0` + `mysql2` + `yaml`）；单角色 config（accounts 为空）与双角色 config 两种情况下 `playwright test --list` 都能按角色列出 login.spec。

来源：铁建投招投标模块（双租户 + 跨租户联动 + DB 双验证）接入前，用户按实际测试需求对插件做的五项裁决。都是不兼容的配置 / 行为变更，所以升 MAJOR。

### 变更

- **多角色登录（`login.accounts[]`）**：init 问「角色清单」后逐角色生成 `name / desc / tenant / username / password / storage_state`，凭据值写 `${E2E_<NAME>_USERNAME}` 类引用、实值用户填 `.env.e2e.local`（每角色一组 `E2E_<NAME>_TENANT / USERNAME / PASSWORD`）。`auth/login.spec.ts` 按角色循环登录、各落一份 `.auth/<ROLE>.json`；`login()` 增加 `storagePath` 参数（两套 fixture 模板同步）。单角色项目 `accounts` 留空即退化为原来的单账号字段。
- **整次运行一个浏览器、一角色一窗口（新增 `references/session-fixture-template.ts` → `fixtures/session.ts`）**：worker 级 `pages('<ROLE>')` fixture 在同一个 browser 里按角色各开一个 context + page，首次用到时创建、之后全程复用；默认 `page` = 第一个角色；`openModule(page, route)` 先 about:blank 再进路由（storageState 重新注入、SPA store 重建）；`E2E_SHARE_BROWSER=0` 退回每用例新开。**修了一个一直存在的缺口**：生成器 / 修复器文档早就要求 `SHARE_BROWSER` / `authenticatedPage`，但插件自带的 fixture 模板从没实现过，业务 spec 拿到的是 Playwright 内置「每用例新 context」的 page——有头模式每条用例弹一个新窗口。`playwright.config.ts` 模板不再全局注入 storageState；新增 config `frontend.fixtures_session`。
- **多角色联动严格按用例步骤顺序**：计划器每条步骤标角色 `[A]` / `[B]`，联动用例步骤按业务先后排、不得重排或跨角色 `Promise.all`；生成器把标签落成 `pages('<ROLE>')`，一条联动用例 = 一个 test 内的有序步骤。`workers: 1` 不变。
- **DB 直查默认开启，连接信息 init 预填**：`db_verify.enabled` 默认 `true`；init Step 1 B11 只读探测后端 yaml 的 `spring.datasource.dynamic.datasource.*`（输出打码），Step 3 把测试库 url / 预发布库 url（同主机同凭据换库名）/ 账号 / 口令写进 `<e2e_root>/.env.e2e.local`（`E2E_DB_URL_TEST` / `E2E_DB_URL_PREPROD` / `E2E_DB_USER` / `E2E_DB_PASS` / `E2E_DB_DATABASE`），**不进 config / spec / 日志、不改前后端任何文件**。新增 `references/db-helper-template.ts`（`fixtures/db.ts`：jdbc url 解析、`queryRow(s)` 强制 tenant_id + deleted 过滤、标识符白名单、`dbHealthy()` 抹口令）与 `references/db-spec-template.ts`（`auth/db.spec.ts` 连通冒烟，不开浏览器）；config 新增 `db_verify.source / database.{test,preprod} / default / helper`，`cred_source` 退化为指引；package.json 模板加 `mysql2`；Pre-flight 新增 DB 连通检查，不通不中止、退化 API-only。
- **数据保留不清理**：生成器规则 5「自建自清 + 幂等清理」改为「自建不清」；计划器数据依赖去掉「谁清理」；`known-traps.md` 两条残留清理的处理改为「用本次 seed 新建前置」；seed 统一前缀 `e2e{MMdd-HHmm}-` 规避唯一名冲突。
- **流水线先问「回归 / 测试」**：原三模式（跑现有不修 / 跑现有 + Heal / 生成新测试）改为两模式——回归 = 跑已有用例出红绿报告，有失败再问是否修；测试 = 没用例的走 Plan → Generate → Run → Heal，有用例的执行并回写 `test.cases.md` 执行状态、落盘 `<test_dir>/<模块>/test.report.md`；支持按用例编号清单执行。
- **e2e 目录可暂不入库**：init 问「是否入库」，选否则把 `<e2e_root>/` 写进 git 根 `.git/info/exclude`（本地忽略，不改仓库 `.gitignore`）。
- 其余：`config-schema.md` / `config-defaults.yaml` / `env-local-template.env` / `login-spec-template.ts` / `linkage-assert-either.md` 同步；修复器凭据 / fixture 路径说明同步；Common Mistakes 新增 5 条。

### 迁移（已有项目）

1. `/wl-e2e:init` 重跑一次（不覆盖已存在文件）：补 `fixtures/session.ts` / `fixtures/db.ts` / `auth/db.spec.ts`、`package.json` 加 `mysql2`、`.env.e2e.local` 补角色块与 DB 段。
2. `playwright.config.ts` 按新模板重生成（去掉全局 `storageState` 注入）。
3. 业务 spec 的 `import { test, expect } from '@playwright/test'` 改为 `from '<relative>/fixtures/session'`，每条用例开头加 `openModule(page, 路由)`；删掉 afterEach / afterAll 清理。
4. `auth/login.spec.ts` 按新模板重生成（按角色循环），config `login.accounts[]` 填角色。

### 已验证

- 临时工程装 `@playwright/test@1.60.0` + `mysql2@3`，把 7 个 TS 模板（session / db / db-spec / login-spec / auth local / auth sso / playwright.config）的占位符替换后 `tsc --noEmit` **零错误**；期间修掉两处真实类型问题：worker 级 fixture 必须放在 `extend` 的第二个类型参数 `W` 里（否则报 `'"worker"' is not assignable to '"test"'`）、`[fn, { scope }]` 元组必须内联在 `base.extend` 里。
- 一条 `import { test, expect, openModule } from '../fixtures/session'` 并使用 `page` / `pages('B')` 的业务 spec 通过类型检查；`playwright test --list` 按角色列出 `login.spec`（A / B 各一条）、`db.spec` 与示例 spec（模块即 project）。
- `config-defaults.yaml` 可被 YAML 解析器解析（`login.accounts` / `db_verify.enabled: true` / `fixtures_session` 就位）；`plugin.json` / `marketplace.json` 可解析；全仓无残留旧名称（`SHARE_BROWSER=true` / `authenticatedPage` / `authedPage` / `E2E_DB_DSN` / `谁清理` / `自建自清` / `跑现有（不修）`）。
- 真实项目（铁建投）init + 冒烟待用户从 `e2e/` 启动会话后执行。

来源：0.2.5 把 `.mcp.json` 收进 e2e_root 后，weiyuntong 子目录布局的 git 根仍留着一个 E2E 文件——`.claude/playwright-test.config.yaml`。用户要求 config 也收进 `e2e/`，让 `e2e/` 完全自治、根目录不留任何 E2E 文件。config-schema 原本就把 `e2e_root` / `frontend.root` 定义为「相对 config 所在项目根」，所以本次是把这条定义正式化（**config 所在目录 = 项目根 = 所有相对路径的基准**）并把文件位置改为跟 e2e_root 走，不是改语义。

### 变更

- **config 位置跟 e2e_root 走**：init 在 `<e2e_root>/.claude/playwright-test.config.yaml` 生成（根布局下 `<e2e_root>` = 项目根，**零变化**）；子目录布局下 config 内 `e2e_root` 填 `.`，`frontend.root` / `views_root` 相对 e2e_root 写 `../<前端>`（init B10 新增旧版探测、Step 3 新增迁移指引：移文件 + 改三个字段 + 删根目录那份）；`backend.repo_path` / `test_dir` / `fixtures_auth` / `storage_state` 不变。
- **向后兼容**：0.2.5 及以前放在 git 根的子目录布局 config 继续可用——pipeline 与四个 agent 的读取顺序统一为「先 cwd，没有再 git 根」，读到后以 config 所在目录为基准，`e2e_root` 非 `.` 时照旧拼前缀。
- **pipeline**：项目配置段改写（两步探测 + 「项目根」= config 所在目录）；路径基准段改写——0.2.6 子目录布局下 cwd = 项目根 = e2e_root 三者重合，前缀与 `cd` 全部省略；老布局才拼 `../`。Pre-flight 第 1 条「在项目根直接跑」改为「不在 e2e_root 下跑」。
- **agents**（miner / generator / healer / planner）：config 读取位置同步改为两步探测，其余 `<e2e_root>` 前缀逻辑不动。
- **references**：config-schema 基准表、字段表、示例、修改配置节同步；config-defaults 头部注释与 `e2e_root` / `frontend.root` 注释同步。
- **`.gitignore` 模板补三项**（子目录布局模板 + 根布局追加项 + Step 5 产物位置）：`.playwright-mcp/`（MCP 浏览器页面快照与 console log——server cwd 在 e2e_root 后落到这里）、`.playwright-artifacts-*/`（runner 被强杀的残留）、`blob-report/`。weiyuntong 盘点时发现这三类此前未被盖住会误入库；git 根还残留 user 级 MCP 时代的 `.playwright-mcp/`（91 个页面快照 + 21 个 console log，Dec 7 ~ Dec 18）与根 `.gitignore` 的一条 `.playwright-mcp`。
- 与 0.2.5 合起来：子目录布局下 git 根不再有任何 E2E 文件，`cd e2e && claude` 即可完整使用。

### 迁移（已有子目录布局项目）

`mv <git根>/.claude/playwright-test.config.yaml <e2e_root>/.claude/`；`e2e_root` 改 `.`，`frontend.root` / `views_root` 加 `../` 前缀；其余字段不动。也可以不迁——老位置继续可用。

### 已验证

- weiyuntong 迁移后以 `e2e/` 为 cwd：`../wlclouds-service-web/src/views/smartFleet/tire/index.vue`、`../wlclouds-service-platform/` 均可达；Playwright 侧代码（config.ts / fixtures / auth spec）不读 config.yaml，零代码影响。

## [0.2.5] — 2026-12-18

来源：weiyuntong（子目录布局 `e2e/`）实测 playwright-test MCP 每次从 `e2e/` 启动 Claude Code 都 `CONNECTION_CLOSED`，用户只能「反复重进」。MCP 日志（`~/Library/Caches/claude-cli-nodejs/<启动目录 slug>/mcp-logs-playwright-test/`）给出原文：`Cannot find module '…/weiyuntong/e2e/e2e/node_modules/@playwright/test/cli.js'`——Claude Code 启动 MCP 子进程的 cwd 是会话启动目录，而 0.2.3 起放在 git 根的 `.mcp.json` args 写 `e2e/node_modules/...`，只有从 git 根启动才对。统计：从 `e2e/` 启动 0/3 成功，从根启动 6/6 成功。

### 变更

- **`.mcp.json` 跟 e2e_root 走，不再固定 git 根**：init 在 `<e2e_root>/.mcp.json` 生成注册，两种布局内容完全一致（`args: ["node_modules/@playwright/test/cli.js", "run-test-mcp-server", "--config", "playwright.config.ts"]`，相对 e2e_root）；根布局下 e2e_root = 项目根，**行为与旧版相同、零影响**。子目录布局下 Claude Code 从 e2e_root 启动即可用（`cd e2e && claude`），不再依赖启动目录恰好是 git 根。
- **init**：A4 探测位置改为 `<R>/.mcp.json`，并新增「git 根残留旧版 `.mcp.json`（args 带子目录前缀）→ 迁移删除、不留两份」；Step 3 说明重写（cwd 机制、实测数据、为什么是 e2e_root）；Step 5 动作从「重启 Claude Code」改为「从 e2e_root 启动 Claude Code」，目录树的根目录不再含 `.mcp.json`，新机器手动步骤补「删 git 根旧版 .mcp.json」。
- **pipeline Pre-flight 第 8 条**：新增前置检查 ⓪「子目录布局下 `pwd` 必须是 e2e_root」，不是则停止并提示从 e2e_root 重启（原目录重进无效，先让子代理落盘）；不可用提示同步改为「从 e2e_root 启动」；补 MCP 日志位置。路径基准段补「会话 cwd 可能是项目根或 e2e_root」的换算规则。Common Mistakes 新增「从 git 根启动 / `.mcp.json` 留在 git 根」一条。
- **补记 7e6d253（已随 main 推送、未单独发版）**：Planner 强制产出 `test.cases.md` 用例清单并与 `test.plan.md` 双向同步；Generator / Healer 回写执行状态；config-schema 把 `test.cases.md` 列入 test_dir 产物。

### 迁移（已有子目录布局项目）

`mv <git根>/.mcp.json <e2e_root>/.mcp.json`，args 去掉 `<R>/` 前缀；git 根不再保留 `.mcp.json`；此后从 `<e2e_root>` 启动 Claude Code。根布局项目无需任何操作。

### 已验证

- weiyuntong 迁移后以 `e2e/` 为 cwd 按 `.mcp.json` 的 args 起 server，`initialize` 秒回 `Playwright Test Runner 1.60.0`；Claude Code 侧加载待用户从 `e2e/` 重进后确认。

## [0.2.4] — 2026-12-02

来源：在 weiyuntong monorepo（Vue 2 service-web + Vue 3 统一登录门户）清除全部 E2E 产物后从零重跑 `/wl-e2e:init`，发现 init 对 SSO 登录链路只有一句话探测、fixture 模板硬编码「离开 /login 即成功」，SSO 项目 init 出来的骨架必错，只能靠会话内手改。本版把「登录链路」做成 init 探测 → 用户确认 → config 结构化字段 → 按 flow 选模板的完整闭环。

### 新增

- **`login.flow: local | sso`**（config-schema / config-defaults）：init Step 1 B9 先判链路类型——grep `VUE_APP_SSO` / `SSOLogin` / 守卫 `location.href` 跳外域只是「机制存在」，flow 跟**目标环境** env 里 `VUE_APP_SSO` 的实际值走（同一仓库常 dev=0 / sit=1），Step 2 必问目标环境。
- **`login.sso.{portal_host, portal_ui_lib, pre_submit[], callback_path, callback_action, error_toast}`**：SSO 链路五个节点的结构化字段——门户域、门户 UI 库、点登录前必做步骤（勾协议等）、回调页路径、回调页操作、门户错误提示节点。
- **B9「登录链路探测」**：local 走原探测；sso 按节点表探（入口 → 跳转 → 门户表单字段 / 按钮禁用条件 / 租户来源 → 门户 UI 库 → **门户自己的**验证码开关 → 回调页 → 路由 → token），产出链路表；探活用 env 里的 scheme（https 不通先试 http）。Step 2 第二批新增第 7 题「登录链路确认」，flow=sso **必问**，链路表原文贴进 question。
- **`references/auth-fixture-sso-template.ts`**：SSO 流的完整 fixture 模板——等门户域 → 清门户 localStorage → 填表 → `ensurePreSubmit`（含 checkbox 的元素确保勾选）→ 点登录 → 成功 = URL 回到被测 origin → `handleCallbackPage`（回调页操作、等离开 `callback_path`）→ 之后才落盘 storageState。
- 两个 fixture 模板统一导出 **`isLoginComplete(url)`**，login-spec-template 改为 `toHaveURL(isLoginComplete)`，一份 spec 模板兼容两种 flow，init 不再改写判定表达式。

### 修复

- **SSO 项目 init 出来的 fixture 必错**：旧模板成功判定「URL 离开 /login」，SSO 链路全程不经过 /login，goto 入口一返回（URL 是 `/`）就误判成功、表单还没填。现按 flow 选模板，init.md 明确禁止拿 local 模板改造成 sso。
- **`backend.repo_path` 在 monorepo 里写错基准**：schema 定义相对 `frontend.root`，但 init B8 没提醒换算，frontend.root 是子目录（如 `wlclouds-service-web`）、后端是同级目录时会直接抄项目根相对路径（`wlclouds-service-platform`），Linkage Miner 找不到后端静默退化成 REQ-only。B8 现要求用 `path.relative` 换算（结果 `../wlclouds-service-platform`），Step 2 第 3 题选项用换算后的值。
- Step 5 汇总新增「登录链路」一行（flow + 链路 + 模板 + 待补全项对应 config 字段）；「换目标环境时 flow / sso / fields / url 要一起改且 fixture 要换模板」写进收尾提醒。
- known-traps 登录节补四条：SSO 判成功、门户必做步骤、门户验证码 / UI 库 / 租户来源独立、http 探活。

### 已验证

- 两个 fixture 模板 + login-spec 模板按 weiyuntong 实际 config 值替换占位符后，在 e2e/ 下 `tsc --noEmit` 与 `playwright test --list` 均通过（local 用本地 dev 定位器，sso 用 SIT 门户定位器）。
- SSO fixture 的链路（等门户域 / 勾协议 / 回到 origin / 选公司）为源码探测结论，真实登录冒烟待用户填凭据后验证；门户 SIT 验证码若开启需补滑块实现。

## [0.2.3] — 2026-12-02

0.2.2 发布后的自查补丁（三处）。

### 修复

- **代理在 MCP 浏览器里用 `browser_type` 输密码登录**：planner / healer 原提示词要求用 config 凭据 UI 登录，密码会进工具调用参数 / transcript，与 known-traps「凭证不落 transcript」矛盾；三个代理的 `tools:` 也都没列 `browser_set_storage_state`。现统一为：登录态由主会话跑 auth spec 刷新（Pre-flight 第 3 条），代理在 `*_setup_page` 后用 `browser_set_storage_state` **只传文件路径**加载 `<e2e_root>/<login.storage_state>`，缺失 / 过期 → 停下让主会话刷新（healer 有 Bash 可自己跑 auth spec），**禁止 `browser_type` 输密码**；三个代理 `tools:` 补 `mcp__playwright-test__browser_set_storage_state`。
- **MCP 影响面写轻了**：0.2.2 只说 user 级注册在子目录布局下 `test_list` / `test_run` 不可用。实测 `browser_navigate` 直接报 `Must setup test`——`browser_*` 必须先 `*_setup_page`，而 setup 依赖 config 的 project / testDir，所以**代理的整条浏览器链路都不可用**。SKILL Pre-flight 第 8 条、known-traps、README 措辞改准。
- **项目根布局下 init 会动前端自己的 TypeScript 版本**：0.2.2 写的是把 `@types/node` / `typescript` 加到根 package.json devDependencies，若项目已有会改写其版本范围。改为只补缺的，已存在不动。

### 变更

- **MCP 注册默认项目级，两种布局统一**：init 在项目根生成 `.mcp.json`（本地 `@playwright/test/cli.js` + `--config`，随仓库入库），项目根布局不再走 user 级 `claude mcp add`；user 级 `npx playwright run-test-mcp-server` 在任何布局都不推荐（cwd 是项目根、跟全局 playwright 版本走），本机已有的同名 user 级注册建议 `claude mcp remove playwright-test -s user`。不再依赖「项目级覆盖同名 user 级」的 scope 优先级假设。全局 playwright 不再是必需项（仅作 init 锁版本的提示来源）。

### 已验证

- 国内镜像 `https://cdn.npmmirror.com/binaries/playwright` 对 1.60 的 cft 构建路径（chrome / headless-shell mac-arm64）返回 200，0.2.2 写入的下载镜像提示有效。
- `browser_set_storage_state` 接受文件路径（不含凭据内容）；必须在 `*_setup_page` 之后调用（之前调用报 `Must setup test`）。恢复登录态后的实际效果需在项目级 `.mcp.json` 生效（重启 Claude Code）后验证。

## [0.2.2] — 2026-12-02

来源：对 `/wl-e2e:init` 做「全新电脑 / 部分就位」开箱即用评审（weiyuntong monorepo 实测）。核心路径（Node ≥18 + 全局 playwright + chromium 已缓存）0.2.1 已可一次跑通；本版补齐缺东西的兜底，并修两处实测硬伤。

### 修复（实测硬伤）

- **独立子目录布局下 user 级 MCP 不可用**：`npx playwright run-test-mcp-server` 的 cwd 是项目根，`test_list` / `test_run` 把整个仓库其它 `*.spec.ts` 扫进来报错，且全局 loader 与 e2e 本地 `@playwright/test` 是两份实例、报 `did not expect test.use() to be called here`，实测 0 tests，`--config` 也救不了。init 现在为子目录布局生成**项目级 `.mcp.json`**（`node <e2e_root>/node_modules/@playwright/test/cli.js run-test-mcp-server --config <e2e_root>/playwright.config.ts`，实测可列出测试）；Step 5「MCP 已就绪」改为以 e2e_root 下 `test_list` 实测为准，不看 `claude mcp list` 的 Connected；SKILL Pre-flight 第 8 条、known-traps、README 同步。
- **e2e 工程缺 `@types/node` / `typescript`，流水线 tsc 校验必报 11 个错**（fixture 用到 `process` / `__dirname` / `node:fs`）：init 生成的 package.json devDependencies 补 `@types/node` + `typescript`，并生成 `tsconfig.json`（与流水线 tsc 参数一致、非 strict）；SKILL Pre-flight 第 1 条与「代码三轮检查」注明。
- **Node <18 下 init 的 `--list` 验证必炸**（`pree2e` 守卫不覆盖 `npm exec`）：Step 3 所有命令先切到探到的 Node ≥18；探不到任何 ≥18 直接停止并给 `nvm install 20` / `brew install node@20`，装完重跑 init；子目录布局生成 `e2e/.nvmrc`。

### 新增（全新电脑兜底）

- Step 1 分 A（本机环境）/ B（项目结构）两组：Node 三态；`@playwright/test` 版本三级兜底（全局 playwright → dry-run 核对本地 chromium revision，已知 1223 ↔ 1.60.0 → `npm view` latest）；浏览器缓存含 Windows 路径、四分支与国内下载镜像 `PLAYWRIGHT_DOWNLOAD_HOST`；MCP 注册探测在 `claude` 不在 PATH 时回退读 `~/.claude.json` / `.mcp.json`。
- Step 1 新增：多前端列候选让用户选 `frontend.root`；已有产物达标检查（devDependencies / config 是否含 `E2E_CHROMIUM_EXECUTABLE` 与 `moduleProjects` / tsconfig）；SSO 探测；被测环境 `curl` 探活与 `login.url` 推断。
- Step 2 拆两批、单次 ≤4 题（原 5 组超 `AskUserQuestion` 上限）；新增「目标环境与登录地址」确认；子目录布局 `pkg_manager` 固定 npm。
- Step 3 `npm install` + `--list` 改为无条件执行（clone 下来的 e2e/ 不再被「已存在跳过」连带跳过）；已存在但不达标的产物在汇总里给补丁。
- Step 4 冒烟前置三项（Node / 被测环境可达 / 浏览器）；Step 5 新增「新机器剩余手动步骤」清单。
- 新模板 `references/env-local-template.env`、`references/login-spec-template.ts`（原先靠 agent 自由发挥，实测出现过注释截断）；login spec 成功判定改为 `not.toHaveURL(/\/login(\?|#|$)/)`，hash / history 都适用。
- README 补「全新电脑接入 5 步」与 MCP 按布局二选一的说明。

### 已验证无需处理

- ffmpeg 缺失不影响带 video 的启动（空缓存目录实测）；`npx` 非交互自动安装（npm 10 实测，不卡确认提示）。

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
