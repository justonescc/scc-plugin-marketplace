---
name: yunxiao-import-cases
description: |
  管理云效用例库中的 E2E 用例：新增(create) / 更新(update) / 删除(remove)。
  流程：先用 CLI 列出所有用例库让用户选 → 问操作类型 → 让用户指定 xlsx → 按用例所属菜单自动建/查目录 → dry-run → 执行 → 校验。
  对应键 = 自定义字段 test.cases（TC 编号），标题不带编号，云效 WANC 编号忽略。
  Triggers: "导入云效用例", "用例导入", "同步用例到云效", "导出/新增/更新/删除云效用例", "test.cases.yunxiao.xlsx 导入", "云效用例库管理"
---

# 云效用例管理（选库 + 三种操作）

把 `test.cases.yunxiao.xlsx` 的用例同步到**用户指定的云效用例库**，支持新增/更新/删除三种操作。本技能固化 2026-12-22 的成功实践：Web UI 导入入口常被禁用（AI 助手未开启、无传统 Excel 导入），唯一通用通道是 aliyun CLI。

## 1. 前置

- 凭据：`ALIBABA_CLOUD_YUNXIAO_ACCESS_TOKEN`、`ALIBABA_CLOUD_YUNXIAO_ORGANIZATION_ID`（只检查存在性，禁止回显明文）
- CLI：`aliyun devops test-hub-* --help` 可用；不可用按公司 skill `alibabacloud-devops` 安装
- Python：`python3` + `openpyxl`

## 2. 标准交互流程（严格按顺序）

### 步骤 1：列库 + 让用户选（每次都做，不默认）
```bash
python3 <skill>/scripts/manage_cases.py --list-repos
```
把输出的库列表整理成选项，用 AskUserQuestion 让用户选**本次操作哪个库**（不给默认值；用户可用"其他"输入库名/id）。

### 步骤 2：问操作类型
用 AskUserQuestion 问用户本次要哪种操作：
- **新增（create）**：xlsx 里的用例全部新建到目标库（带 test.cases / 优先级 / 类型 / 是否通过）
- **更新（update）**：按 test.cases 字段找到已有用例，**先删除旧用例、再按 xlsx 全量重建**（= 删除+新增）。因为表格已是更新后的全量内容，这样可以连 test.cases / 优先级 / 类型 / 是否通过等自定义字段一起更新
- **删除（remove）**：按 test.cases 字段找到已有用例，删除

### 步骤 3：让用户指定 xlsx 路径
用 AskUserQuestion 问 xlsx 绝对路径（默认可提示 `e2e/<模块>/docs/test.cases.yunxiao.xlsx`——1.2.0 起设计资产在模块的 `docs/` 子目录，如 `e2e/erp-tender/docs/test.cases.yunxiao.xlsx`——让用户确认或修改）。确认文件存在、表头 12 列、编号唯一。

### 步骤 4：dry-run（只读预演）
```bash
python3 <skill>/scripts/manage_cases.py --repo <选定库> --xlsx <路径> --mode <create|update|remove> --dry-run
```
create 模式会按 xlsx 的「目录」列（半角 `|` 分隔，对应系统菜单）检查目录：**库里有就直接放，没有就规划创建**。update/remove 会建立 test.cases 索引（逐条读，约 90 秒/73 条）。预演打印每条计划，给用户过目。

### 步骤 5：等用户确认（写操作必须授权）
把 dry-run 结果给用户，明确问"确认执行？"。共享系统写操作，不得跳过。

### 步骤 6：执行
```bash
python3 <skill>/scripts/manage_cases.py --repo <选定库> --xlsx <路径> --mode <create|update|remove>
# create 可选：--owner <用户id> 指定负责人（不传则从现有用例推断）
# create 可选：--priority P1 --type 自动化测试 --pass-value 已通过（默认值）
```

### 步骤 7：校验 + 报告
```bash
python3 <skill>/scripts/verify.py --repo <选定库> --expect <xlsx用例数>
```
报告：操作模式、目标库、成功/失败/跳过条数。

## 3. 目录处理（按系统菜单）

xlsx「目录」列如 `招标中心|项目管理`，脚本按 `|` 拆层级：
- 用 `test-hub-list-directories` 查目标库已有目录
- 有同名目录 → 直接用其 id
- 没有 → 用 `test-hub-create-directory` 逐级创建（先建父级再建子级）
- 这正好兼容"新增/增加/移除"场景：新菜单自动建目录，已有菜单复用

## 4. 关键约定

- **对应键**：自定义字段 `test.cases`（string），写入 xlsx「用例编号」列的 TC 编号
- **标题**：xlsx 原始标题，**不带 TC 编号**
- **云效编号 WANC-xxx**：自动生成，忽略
- 字段 id / option id / 目录 id 全部从目标库动态发现，脚本不写死

## 5. 限制与红线

- `test-hub-update-testcase` **不支持 `--custom-field-values`**：所以 update 模式不用它，而是走「删除+新增重建」，确保 test.cases / 优先级 / 类型 / 是否通过等自定义字段都能按更新后的表格重建。
- 对应键永远是 `test.cases` 字段，不是标题前缀、不是 WANC 编号
- create 不去重：若库中已有相同 test.cases 编号，create 会产生重复——由用户保证 xlsx 与库状态一致（用户已确认会先在云效维护）
- 删除有最终一致性：删后等 2 秒再核对
- 优先级/类型必须传 option id（脚本自动发现），传显示值报「字段值无效」
- 导入是共享系统写操作，执行前必须用户明确授权；禁止回显 token 明文
