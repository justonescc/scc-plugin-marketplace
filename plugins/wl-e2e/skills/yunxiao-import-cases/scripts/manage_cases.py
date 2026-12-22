# -*- coding: utf-8 -*-
"""云效用例管理：新增(create) / 更新(update=删除+新增重建) / 删除(remove)。

用法：
  python3 manage_cases.py --list-repos                              # 列用例库供选择
  python3 manage_cases.py --repo 铁建投 --xlsx /abs/path.xlsx --mode create --dry-run
  python3 manage_cases.py --repo 铁建投 --xlsx /abs/path.xlsx --mode create
  python3 manage_cases.py --repo 铁建投 --xlsx /abs/path.xlsx --mode update   # 删除+新增重建
  python3 manage_cases.py --repo 铁建投 --xlsx /abs/path.xlsx --mode remove

对应键 = 自定义字段 test.cases（TC 编号）。字段/option/目录 id 全部从目标库动态发现。
"""
import argparse, openpyxl, json, subprocess, re, time

def cli(*args):
    last=None
    for attempt in range(4):  # 偶发网络抖动重试：直连云效偶发 read tcp timeout
        r=subprocess.run(['aliyun','devops',*args],capture_output=True,text=True)
        if r.returncode==0:
            try: return json.loads(r.stdout)
            except Exception as e: last=f"JSON 解析失败: {e}"
        else:
            last=f"{r.stdout[:300]}{r.stderr[:300]}"
        if attempt<3: time.sleep(1.5*(attempt+1))
    raise RuntimeError(f"CLI 失败(已重试 3 次): {' '.join(args)}\n{last}")

def resolve_repo(name_or_id):
    if re.fullmatch(r'[0-9a-f]{32}', name_or_id or ''):
        repos=cli('test-hub-list-test-repo','--per-page','100')
        m=[r for r in repos if r['testRepoIdentifier']==name_or_id]
        return name_or_id,(m[0]['name'] if m else name_or_id)
    repos=cli('test-hub-list-test-repo','--name',name_or_id,'--per-page','100')
    exact=[r for r in repos if r['name']==name_or_id]
    if not exact: raise RuntimeError(f"未找到用例库「{name_or_id}」，可用：{[r['name'] for r in repos]}")
    return exact[0]['testRepoIdentifier'],exact[0]['name']

def discover_fields(repo):
    fields=cli('test-hub-get-testcase-field-config','--id',repo)
    out={'testcases':None,'priority':None,'priority_opts':{},'type':None,'type_opts':{},'pass':None}
    for f in fields:
        name=f['name']; fid=f['id']; opts={o['value']:o['id'] for o in (f.get('options') or [])}
        if name=='test.cases': out['testcases']=fid
        elif name=='优先级': out['priority']=fid; out['priority_opts']=opts
        elif name=='类型': out['type']=fid; out['type_opts']=opts
        elif name=='是否通过': out['pass']=fid
    return out

def discover_owner(repo):
    cases=cli('test-hub-search-testcases','--id',repo,'--per-page','1')
    if cases and cases[0].get('assignedTo'): return cases[0]['assignedTo']['id']
    return None

def ensure_dirs(repo, directory_names, dry_run):
    existing=cli('test-hub-list-directories','--id',repo)
    by_name={d['name']:d for d in existing}
    root=next((d['id'] for d in existing if d.get('parentId') is None), None)
    def ensure(name,parent):
        if name in by_name: return by_name[name]['id']
        if dry_run: return f'DRYRUN:{name}'
        r=cli('test-hub-create-directory','--id',repo,'--name',name,'--parent-identifier',parent)
        by_name[name]=r; print('  建目录:',name,'=>',r['id']); return r['id']
    mapping={}
    for full in directory_names:
        parent=root
        for part in [p.strip() for p in full.split('|')]: parent=ensure(part,parent)
        mapping[full]=parent
    return mapping

def load_index(repo, field_id):
    """test.cases 字段值 -> 用例 的索引"""
    cases=cli('test-hub-search-testcases','--id',repo,'--per-page','200')
    idx={}
    for c in cases:
        time.sleep(0.2)
        det=cli('test-hub-get-testcase','--id',c['id'],'--test-repo-id',repo)
        for f in det.get('customFieldValues',[]):
            if f['fieldId']==field_id:
                for v in f['values']: idx[v['displayValue']]=c
    return idx

def split_blocks(s):
    if not s: return []
    return [b.strip() for b in re.split(r'(?=【\d+】)',str(s)) if b.strip()]

def do_create(repo_id, rows, fields, dirmap, owner, args):
    """按 xlsx 全量新建（update 重建也复用此函数）"""
    pv=fields['priority_opts'].get(args.priority); tv=fields['type_opts'].get(args.type)
    if not pv or not tv: raise RuntimeError(f"优先级/类型选项不存在: {list(fields['priority_opts'])} / {list(fields['type_opts'])}")
    ok=fail=0
    for i,row in enumerate(rows):
        code,title,directory=row[0],row[1],row[2]
        if not title or not directory: continue
        did=dirmap.get(str(directory))
        if not did and not args.dry_run: print('SKIP 目录缺失',directory); fail+=1; continue
        st=split_blocks(row[5]); ex=split_blocks(row[6])
        content=[{'step':st[j] if j<len(st) else '', 'expected':ex[j] if j<len(ex) else ''} for j in range(max(len(st),len(ex)))]
        pass_val=str(row[11]) if len(row)>11 and row[11] else args.pass_value  # 按 xlsx「是否通过」逐行写入，不固定用 --pass-value
        cfv=json.dumps({fields['testcases']:str(code),fields['priority']:pv,fields['type']:tv,fields['pass']:pass_val},ensure_ascii=False)
        if args.dry_run:
            print(f"  [create] {code} | {title} | 目录={directory}"); ok+=1; continue
        cmd=['aliyun','devops','test-hub-create-testcase','--id',repo_id,
             '--subject',str(title),'--assigned-to',owner,'--directory-id',did,
             '--pre-condition',str(row[4] or ''),
             '--test-steps',json.dumps({'content':content,'contentType':'TABLE'},ensure_ascii=False),
             '--custom-field-values',cfv]
        p=subprocess.run(cmd,capture_output=True,text=True)
        if p.returncode==0:
            ok+=1
            if ok%10==0: print(f'progress {i+1}/{len(rows)} ok={ok}',flush=True)
        else: fail+=1; print(f'FAIL create {code}: {p.stdout[:140]}{p.stderr[:140]}',flush=True)
    return ok,fail

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--list-repos',action='store_true')
    ap.add_argument('--repo')
    ap.add_argument('--xlsx')
    ap.add_argument('--mode',choices=['create','update','remove'],default='create')
    ap.add_argument('--owner')
    ap.add_argument('--priority',default='P1')
    ap.add_argument('--type',default='自动化测试')
    ap.add_argument('--pass-value',default='已通过')
    ap.add_argument('--dry-run',action='store_true')
    args=ap.parse_args()

    if args.list_repos:
        repos=cli('test-hub-list-test-repo','--per-page','100')
        print('可用用例库:')
        for r in repos: print(f"  {r['name']}  (id={r['testRepoIdentifier']})")
        return
    if not args.repo or not args.xlsx: ap.error('必须提供 --repo 和 --xlsx')

    repo_id,repo_name=resolve_repo(args.repo)
    print(f"目标用例库: {repo_name} ({repo_id})  模式={args.mode}")
    fields=discover_fields(repo_id)
    if not fields['testcases']: raise RuntimeError("目标库缺少自定义字段「test.cases」")
    ws=openpyxl.load_workbook(args.xlsx).active
    rows=[[ws.cell(r,c).value for c in range(1,13)] for r in range(2,ws.max_row+1)]
    dirs=sorted(set(str(r[2]) for r in rows if r[2]))

    if args.mode=='create':
        dirmap=ensure_dirs(repo_id,dirs,args.dry_run)
        owner=args.owner or discover_owner(repo_id)
        if not owner: raise RuntimeError("无法确定负责人，请 --owner 指定")
        ok,fail=do_create(repo_id,rows,fields,dirmap,owner,args)
        print(f'DONE create: ok={ok} fail={fail}')
        return

    if args.mode=='remove':
        print('建立 test.cases 索引（逐条读取）...')
        idx=load_index(repo_id,fields['testcases'])
        print(f'索引到 {len(idx)} 条')
        ok=fail=skip=0
        for row in rows:
            code=str(row[0]) if row[0] else ''
            c=idx.get(code)
            if not c: skip+=1; print(f'  SKIP 未找到 {code}'); continue
            if args.dry_run: print(f'  [remove] {code}'); ok+=1; continue
            p=subprocess.run(['aliyun','devops','test-hub-delete-testcase','--id',c['id'],'--test-repo-id',repo_id],capture_output=True,text=True)
            if p.returncode==0: ok+=1
            else: fail+=1; print(f'FAIL remove {code}: {p.stdout[:140]}',flush=True)
        print(f'DONE remove: ok={ok} fail={fail} skip={skip}')
        return

    # update = 删除旧用例 + 全量新建
    print('【update 模式 = 先删除同编号旧用例，再按 xlsx 全量重建（含自定义字段更新）】')
    print('建立 test.cases 索引（逐条读取）...')
    idx=load_index(repo_id,fields['testcases'])
    print(f'索引到 {len(idx)} 条已有用例，待删除')
    del_ok=del_fail=0
    for code,c in idx.items():
        if args.dry_run: print(f'  [del] {code}'); del_ok+=1; continue
        p=subprocess.run(['aliyun','devops','test-hub-delete-testcase','--id',c['id'],'--test-repo-id',repo_id],capture_output=True,text=True)
        if p.returncode==0: del_ok+=1
        else: del_fail+=1; print(f'FAIL del {code}: {p.stdout[:140]}',flush=True)
    print(f'删除完成: ok={del_ok} fail={del_fail}')
    time.sleep(2)
    dirmap=ensure_dirs(repo_id,dirs,args.dry_run)
    owner=args.owner or discover_owner(repo_id)
    if not owner: raise RuntimeError("无法确定负责人，请 --owner 指定")
    ok,fail=do_create(repo_id,rows,fields,dirmap,owner,args)
    print(f'DONE update: 删除 ok={del_ok}/fail={del_fail} + 新建 ok={ok}/fail={fail}')

if __name__=='__main__':
    main()
