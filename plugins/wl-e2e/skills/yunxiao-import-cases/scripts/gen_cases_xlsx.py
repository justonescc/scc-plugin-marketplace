#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 docs/test.cases.md 唯一主表生成云效导入版 docs/test.cases.yunxiao.xlsx（R1 / R4）。

用法：
  python3 -I <plugin>/skills/yunxiao-import-cases/scripts/gen_cases_xlsx.py [<模块目录>] [--config <config.yaml>]
  python3 -I <plugin>/skills/yunxiao-import-cases/scripts/gen_cases_xlsx.py [<模块目录>] --check-only

规则：
- 前置按「1. 2.」拆行；步骤 / 预期按「【n】」拆行，一行一步（各 ≥ 3 步且逐行一一对应）
- 标题三段式 + 全量校验；目录由标题第一段机械决定（映射来自项目 config 的 yunxiao.case_dirs）
- 是否通过：✅ 通过 → 已通过；其余 → 未通过
- 目录映射不硬编码业务页面：在项目 .claude/playwright-test.config.yaml 里配置 yunxiao 段：
    yunxiao:
      case_dirs: { "<页面>": "<中心>|<页面>" }
      cross_dir: "<中心>|<模块>-跨模块"
      label: "<迭代标识>"
      owner: scc
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

import yaml
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

HEADERS = ["用例编号", "标题", "目录", "负责人", "前置条件", "步骤描述", "预期结果", "关联需求", "优先级", "类型", "标签", "是否通过"]
WIDTHS = [11, 48, 22, 8, 30, 52, 52, 10, 8, 12, 12, 10]


def find_config(start: Path) -> Path | None:
    for base in [start, *list(start.parents)[:6]]:
        p = base / ".claude" / "playwright-test.config.yaml"
        if p.is_file():
            return p
    return None


def load_yunxiao_cfg(cfg_path: Path | None) -> dict:
    cfg = {"case_dirs": {}, "cross_dir": "", "label": "", "owner": "scc", "priority": "P1", "type": "自动化测试"}
    if cfg_path and cfg_path.is_file():
        data = yaml.safe_load(cfg_path.read_text(encoding="utf-8")) or {}
        cfg.update({k: v for k, v in (data.get("yunxiao") or {}).items() if v not in (None, "")})
    return cfg


def split_pre(text: str) -> list[str]:
    parts = re.split(r"(?<=\S)\s+(?=\d+\.\s?)", text.strip())
    out = []
    for p in parts:
        p = p.strip()
        if not p:
            continue
        if not re.match(r"^\d+\.\s", p):
            p = re.sub(r"^(\d+)\.?\s*", r"\1. ", p)
        out.append(p)
    return out


def split_steps(text: str) -> list[str]:
    parts = [p.strip().rstrip("；;") for p in re.split(r"(?=【\d】)", text.strip())]
    return [p for p in parts if p]


def check_title(no: str, title: str) -> list[str]:
    errs = []
    if title.count("-") != 2:
        errs.append(f"{no} 标题须恰好两个半角 -：{title}")
    segs = title.split("-")
    if len(segs) == 3:
        if any(not s.strip() for s in segs):
            errs.append(f"{no} 标题存在空段：{title}")
        if re.search(r"[()（）]", title):
            errs.append(f"{no} 标题含括号：{title}")
        if title.endswith("测试"):
            errs.append(f"{no} 标题以「测试」结尾：{title}")
        if "+" in title or "→" in title:
            errs.append(f"{no} 标题含 + 或 →：{title}")
        if len(segs[0]) > 10:
            errs.append(f"{no} 标题第一段过长（>10）：{segs[0]}")
    return errs


def dir_of(title: str, module_name: str, cfg: dict) -> str:
    first = title.split("-")[0]
    case_dirs = cfg["case_dirs"] or {}
    if first in case_dirs:
        return case_dirs[first]
    cross = cfg["cross_dir"] or f"{module_name}-跨模块"
    return cross.replace("<模块>", module_name)


def check_xlsx(xlsx: Path, cfg: dict, module_name: str) -> list[str]:
    """导入前校验：目录映射一致性 + 标题三段式 + 步骤/预期行数。"""
    errs = []
    if not xlsx.is_file():
        return [f"找不到 {xlsx}"]
    ws = load_workbook(xlsx).active
    hdr = [c.value for c in ws[1]]
    if hdr != HEADERS:
        return [f"表头不符 12 列固定顺序：{hdr}"]
    idx = {h: i for i, h in enumerate(hdr)}
    seen = set()
    case_dirs = cfg["case_dirs"] or {}
    for r in ws.iter_rows(min_row=2, values_only=True):
        no, title, d, steps, expects = (r[idx[k]] for k in ("用例编号", "标题", "目录", "步骤描述", "预期结果"))
        if not no:
            continue
        if no in seen:
            errs.append(f"{no} 编号重复")
        seen.add(no)
        errs += check_title(no, str(title or ""))
        s_list, e_list = split_steps(str(steps or "")), split_steps(str(expects or ""))
        if len(s_list) != len(e_list):
            errs.append(f"{no} 步骤 {len(s_list)} 步 vs 预期 {len(e_list)} 行，须逐行对应")
        if len(s_list) < 3:
            errs.append(f"{no} 步骤仅 {len(s_list)} 步（最少 3 步）")
        if case_dirs:
            first = str(title or "").split("-")[0]
            want = case_dirs.get(first, dir_of(str(title or ""), module_name, cfg))
            if d != want:
                errs.append(f"{no} 目录不合规：实际「{d}」，应按标题第一段「{first}」→「{want}」")
    return errs


def main() -> int:
    ap = argparse.ArgumentParser(description="从 test.cases.md 生成并校验云效导入版 xlsx")
    ap.add_argument("module", nargs="?", default=".", help="模块目录（含 docs/test.cases.md；默认当前目录）")
    ap.add_argument("--config", help="项目 .claude/playwright-test.config.yaml 路径（默认向上自动查找）")
    ap.add_argument("--check-only", action="store_true", help="仅校验已有 xlsx，不重新生成")
    args = ap.parse_args()

    module = Path(args.module)
    cases_md = module / "docs" / "test.cases.md"
    if not cases_md.is_file():
        cases_md = module / "test.cases.md"
    xlsx = cases_md.parent / "test.cases.yunxiao.xlsx"
    cfg_path = Path(args.config) if args.config else find_config(module.resolve())
    cfg = load_yunxiao_cfg(cfg_path)
    module_name = module.resolve().name if module.resolve().name != "." else cases_md.parent.parent.name

    if args.check_only:
        errors = check_xlsx(xlsx, cfg, module_name)
        print(f"校验 {xlsx}：{'通过' if not errors else '不通过'}")
        for e in errors:
            print("  -", e)
        return 1 if errors else 0
    if not cases_md.is_file():
        print(f"找不到 {cases_md}", file=sys.stderr)
        return 1
    if not cfg["case_dirs"]:
        print("提示：项目 config 未配置 yunxiao.case_dirs，目录暂按标题第一段 / <模块>-跨模块填写；请补齐页面→目录映射")

    rows, errors, seen = [], [], set()
    for ln in cases_md.read_text(encoding="utf-8").splitlines():
        if not ln.startswith("| TC-"):
            continue
        cells = [c.strip() for c in ln.strip().strip("|").split("|")]
        if len(cells) != 6:
            errors.append(f"列数≠6：{ln[:60]}")
            continue
        no, title, pre, steps, expects, status = cells
        if no in seen:
            errors.append(f"编号重复：{no}")
        seen.add(no)
        errors += check_title(no, title)
        s_list, e_list = split_steps(steps), split_steps(expects)
        if len(s_list) != len(e_list):
            errors.append(f"{no} 步骤 {len(s_list)} 步 vs 预期 {len(e_list)} 行，须逐行对应")
        if len(s_list) < 3:
            errors.append(f"{no} 步骤仅 {len(s_list)} 步（最少 3 步）")
        if re.search(r"→", steps) or re.search(r"→", pre):
            errors.append(f"{no} 步骤/前置含 →（须拆步）")
        passed = "已通过" if status.startswith("✅") else "未通过"
        rows.append([no, title, dir_of(title, module_name, cfg), cfg["owner"], "\n".join(split_pre(pre)),
                     "\n".join(s_list), "\n".join(e_list), "", cfg["priority"], cfg["type"], cfg["label"], passed])

    wb = Workbook()
    ws = wb.active
    ws.title = "test.cases"
    ws.append(HEADERS)
    for r in rows:
        ws.append(r)
    hf = PatternFill("solid", fgColor="DDEBF7")
    for i, w in enumerate(WIDTHS, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for c in ws[1]:
        c.font = Font(bold=True)
        c.fill = hf
        c.alignment = Alignment(vertical="center", horizontal="center")
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical="top")
    wb.save(xlsx)

    print(f"cases.md 主表行数={len(rows)}  xlsx 数据行={ws.max_row - 1}  → {xlsx}")
    dirs = {}
    for r in rows:
        dirs[r[2]] = dirs.get(r[2], 0) + 1
    print("目录分布:", dirs)
    print("已通过:", sum(1 for r in rows if r[11] == "已通过"), " 未通过(待执行):", sum(1 for r in rows if r[11] == "未通过"))
    if errors:
        print("\n⚠ 校验不过：")
        for e in errors:
            print("  -", e)
        return 1
    print("标题/步骤/目录校验：通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
