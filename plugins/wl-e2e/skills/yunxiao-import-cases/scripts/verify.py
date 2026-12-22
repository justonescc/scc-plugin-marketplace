# -*- coding: utf-8 -*-
"""导入后校验：总数、test.cases 字段抽样、目录分布。对应键=test.cases 字段。"""
import argparse, json, subprocess, sys, time

def cli(*args):
    r=subprocess.run(['aliyun','devops',*args],capture_output=True,text=True)
    if r.returncode!=0:
        print('CLI 失败:',r.stdout[:180],r.stderr[:180]); return None
    return json.loads(r.stdout)

def resolve_repo(name_or_id):
    if re.fullmatch(r'[0-9a-f]{32}', name_or_id or ''): return name_or_id
    repos=cli('test-hub-list-test-repo','--name',name_or_id,'--per-page','100') or []
    exact=[r for r in repos if r['name']==name_or_id]
    if not exact: raise RuntimeError(f"未找到用例库「{name_or_id}」")
    return exact[0]['testRepoIdentifier']

import re
ap=argparse.ArgumentParser()
ap.add_argument('--repo',required=True,help='用例库名称或 id')
ap.add_argument('--expect',type=int,default=73,help='期望新增用例数（默认73）')
args=ap.parse_args()
repo=resolve_repo(args.repo)
fields=cli('test-hub-get-testcase-field-config','--id',repo)
field_id=next((f['id'] for f in fields if f['name']=='test.cases'), None)
if not field_id:
    print('⚠️ 目标库缺少 test.cases 字段'); sys.exit(1)

d=cli('test-hub-search-testcases','--id',repo,'--per-page','200')
print('用例库总数=',len(d),'(期望 原有+',args.expect,')')
# 抽样检查 test.cases 字段
sample=d[-3:]
print('test.cases 字段抽样:')
for x in sample:
    time.sleep(0.5)
    det=cli('test-hub-get-testcase','--id',x['id'],'--test-repo-id',repo)
    if not det: continue
    vals=[v['displayValue'] for f in det.get('customFieldValues',[]) if f['fieldId']==field_id for v in f['values']]
    print(' ',x['customCode'],'|',x['subject'],'-> test.cases =',vals)
