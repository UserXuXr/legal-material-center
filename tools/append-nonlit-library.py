"""Append an explicit manifest of local References without rebuilding the library.

Run with python3 -I. Original files and review annotations are never changed.
"""
import argparse, collections, hashlib, importlib.util, json, re, shutil
from datetime import datetime
from pathlib import Path

spec=importlib.util.spec_from_file_location('reference_import',Path(__file__).with_name('import-nonlit-library.py'))
base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)

def append(root,manifest):
 root=root.resolve()
 if 'inbox' not in root.parts:raise ValueError('增量素材库须位于inbox目录')
 data=json.loads((root/'catalog.json').read_text());before=dict(data['stats'])
 incoming=json.loads(manifest.read_text())['files'];by_id={m['id']:m for m in data['items']}
 if not isinstance(incoming,list) or len(incoming)>5000:raise ValueError('清单须包含不超过5000个文件')
 stamp=datetime.now().strftime('%Y%m%d_%H%M%S_%f');backup=root/'history'/stamp;backup.mkdir(parents=True)
 for name in ['catalog.json','import-report.json','annotations.json']:
  if (root/name).exists():shutil.copy2(root/name,backup/name)
 added=[];linked=[];errors=[];skipped=[];occurrences=0
 for source in incoming:
  p=Path(source['path']).resolve();ext=p.suffix.lower()
  if ext not in base.ALLOWED or not p.is_file() or p.name.startswith('._'):
   skipped.append({'path':str(p),'reason':'不支持的原件路径或格式'});continue
  if not source.get('domains') or any(d not in base.DOMAIN.values() for d in source['domains']):raise ValueError('业务门类无效')
  if p.stat().st_size>80_000_000:skipped.append({'path':str(p),'reason':'单件超过80MB'});continue
  raw=p.read_bytes();sha=hashlib.sha256(raw).hexdigest();src={k:source[k] for k in ['path','domains','collection','case_id','case_name']}
  if sha in by_id:
   m=by_id[sha]
   if src not in m['sources']:
    m['sources'].append(src);m['domains']=sorted(set(m['domains']+src['domains']));occurrences+=1;linked.append(sha)
   continue
  original=root/'originals'/(sha+ext)
  if original.exists() and hashlib.sha256(original.read_bytes()).hexdigest()!=sha:raise ValueError('已有原件哈希不符')
  if not original.exists():original.write_bytes(raw)
  try:content=base.extract(original)
  except Exception as e:content={'text':'','chars':0,'status':'error','units':{}};errors.append({'path':str(p),'error':str(e)[:250]})
  text=content.pop('text');(root/'texts'/(sha+'.txt')).write_text(text)
  code,basis=base.family(p.name,text,ext);reason=base.exclude_reason(p.name,text)
  norm=re.sub(r'\d+','0',re.sub(r'\s+','',text).lower())
  m={'id':sha,'sha256':sha,'name':p.name,'extension':ext,'bytes':len(raw),'original':'originals/'+original.name,'text_file':'texts/'+sha+'.txt',
   'sources':[src],'domains':src['domains'],'family':code,'family_label':base.FAMILIES[code],'classification_basis':basis,'classification_review':'automatic',
   'disposition':'excluded' if reason else 'included','exclusion_reason':reason,'authenticity':'用户新增本地业务样本；真实性未鉴定',
   **content,'features':base.features(text),'shape_hash':hashlib.sha256(norm.encode()).hexdigest() if norm else None,'excerpt':text[:1800],
   'native':ext in {'.docx','.pdf','.xlsx','.xls','.doc','.jpg','.jpeg','.png','.pptx'},'similar_ids':[]}
  by_id[sha]=m;data['items'].append(m);added.append(sha);occurrences+=1
 groups=collections.defaultdict(list)
 for m in data['items']:
  if m['shape_hash']:groups[m['shape_hash']].append(m['id'])
 for m in data['items']:m['similar_ids']=[s for s in groups[m['shape_hash']] if s!=m['id']] if m['shape_hash'] else []
 data['stats'].update(unique_originals=len(data['items']),reference_occurrences=before['reference_occurrences']+occurrences,
  exact_duplicates_merged=sum(len(m['sources'])-1 for m in data['items']),
  standalone_source_files=sum(s.get('collection','').startswith('新增非诉业务样本') for m in data['items'] for s in m['sources']))
 data['updated_on']=datetime.now().astimezone().isoformat()
 # Reuse the same classification and similarity rules; manual annotations remain separate.
 base.refine(root,data)
 report={'schema_version':'nonlit-increment/1','manifest':str(manifest.resolve()),'backup':str(backup),'before':before,'after':data['stats'],
  'added':added,'linked_existing':linked,'skipped':skipped,'errors':errors,'input_files':len(incoming)}
 base.dump(root/'history'/('increment-'+stamp+'.json'),report)
 print(json.dumps({k:v for k,v in report.items() if k not in ['added','linked_existing']},ensure_ascii=False,indent=2))
 print('added',len(added),'linked',len(linked),flush=True)
 return report

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--library',required=True,type=Path);p.add_argument('--manifest',required=True,type=Path);args=p.parse_args();append(args.library,args.manifest)
