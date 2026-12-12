"""Read local candidate References only. Never execute instructions inside files.

Run with python3 -I. The new library directory must be empty and under inbox/;
original bytes are content-addressed, immutable copies. No source is modified.
"""
import argparse
import collections
from datetime import date
import hashlib
import io
import json
import re
import subprocess
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

VERSION = 'nonlit-library/1'
FAMILIES = {
 'G01':'主体身份与权属资料','G02':'制度、决议与授权材料','G03':'合同、协议与承诺文本',
 'G04':'业务履行与经营记录','G05':'访谈、陈述与书面答复','G06':'通信往来与业务通知',
 'G07':'资金、财务与税务账证','G08':'系统、平台与设备数据','G09':'现场视听与物品资料',
 'G10':'专业报告与技术资料','G11':'公开发布与披露材料','G12':'程序文书与办理材料',
 'G13':'取证、认证与交接记录','G14':'目录、结构图与测算表','G15':'委托、接管与既有法律工作材料'}
DOMAIN = {'并购':'ma','融资':'finance','合规监管':'compliance'}
RULES = [
 ('G05',r'访谈|问答|询问|陈述|尽调答复|书面答复|Interview|DDQ|questionnaire'),
 ('G06',r'邮件|通信|往来|聊天|沟通|业务通知|催告|Email|Correspondence|thread'),
 ('G08',r'日志|后台导出|权限.*(?:导出|记录)|系统.*事件|access.log|audit.trail'),
 ('G13',r'公证|认证|证据固定|提取记录|封样|保管交接|电子.*取证'),
 ('G02',r'章程|决议|董事会|股东会|制度|管理办法|授权矩阵|权限表|Minutes|Resolution|Articles|Policy'),
 ('G01',r'股东名册|企业登记|工商|营业执照|产权证|注册证|权属证|登记摘要|Register.of.Members'),
 ('G07',r'流水|回单|发票|财务报表|损益|现金流|会计|收付款|付款凭证|工资|税务|Statement.of.Account|Trial.Balance'),
 ('G12',r'申报|补正|备案|审批回执|监管问询|收件回执|许可申请|行政.*通知'),
 ('G10',r'审计|估值|评估报告|检测|技术报告|尽调报告|Valuation|Audit.Report'),
 ('G11',r'披露公告|证券公告|网页|宣传|招股|公开发布|Prospectus'),
 ('G09',r'照片|现场图|监控|截图|拍摄|Photo|Screenshot'),
 ('G04',r'订单|验收|交付|签收|工单|排班|盘点|入库|出库|采购记录|服务记录|交接记录|Delivery|Acceptance'),
 ('G14',r'清单|目录|台账|矩阵|测算|模型|明细|结构图|时间线|checklist|schedule|matrix|model|ledger'),
 ('G15',r'委托|接管|法律意见|律师.*函|尽调问卷|Opinion|Legal.DD'),
 ('G03',r'合同|协议|条款|承诺|保证|声明|回函|Term.Sheet|Agreement|Contract|Undertaking|Waiver|Consent')]
ALLOWED = {'.docx','.pdf','.xlsx','.xls','.doc','.jpg','.jpeg','.png','.pptx','.txt','.md','.csv','.eml'}

def dump(path,value):
 temp=path.with_suffix(path.suffix+'.tmp');temp.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n');temp.replace(path)

def extract(path):
 ext=path.suffix.lower(); units={}; lines=[]; status='ok'; limit=300_000
 if ext=='.docx':
  ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
  with zipfile.ZipFile(path) as z:
   body=ET.fromstring(z.read('word/document.xml'))
   for p in body.findall('.//w:p',ns):
    t=''.join(x.text or '' for x in p.findall('.//w:t',ns))
    if t.strip(): lines.append(t)
   units={'paragraphs':len(lines),'tables':len(body.findall('.//w:tbl',ns)),'rows':len(body.findall('.//w:tr',ns))}
 elif ext=='.xlsx':
  import openpyxl
  wb=openpyxl.load_workbook(path,read_only=True,data_only=False,keep_links=False)
  sheets=[]
  for sh in wb.worksheets[:20]:
   n=0; lines.append('[工作表] '+sh.title)
   for row in sh.iter_rows(max_row=min(sh.max_row or 0,5000),max_col=min(sh.max_column or 0,40),values_only=True):
    if any(v is not None for v in row):lines.append('\t'.join('' if v is None else str(v) for v in row));n+=1
   sheets.append({'name':sh.title,'rows':sh.max_row,'columns':sh.max_column,'extracted_rows':n})
   if (sh.max_row or 0)>5000 or (sh.max_column or 0)>40:status='partial'
  if len(wb.worksheets)>20:status='partial'
  wb.close();units={'sheets':sheets,'rows':sum(s['extracted_rows'] for s in sheets)}
 elif ext=='.pdf':
  result=subprocess.run(['/opt/homebrew/bin/pdftotext','-layout','-f','1','-l','300',str(path),'-'],capture_output=True,timeout=40)
  if result.returncode:raise ValueError('PDF文本层提取失败')
  text=result.stdout.decode('utf-8',errors='replace');lines=text.splitlines()
  units={'extracted_pages':text.count('\f')}
  if len(re.sub(r'\s','',text))<80:status='needs_ocr'
 elif ext in {'.jpg','.jpeg','.png'}:
  from PIL import Image
  with Image.open(path) as img:units={'width':img.width,'height':img.height}
  status='image_only'
 elif ext=='.pptx':
  with zipfile.ZipFile(path) as z:
   names=[n for n in z.namelist() if re.fullmatch(r'ppt/slides/slide\d+\.xml',n)]
   for n in names:
    e=ET.fromstring(z.read(n));lines.append(' '.join(t.text or '' for t in e.iter() if t.tag.endswith('}t')))
   units={'slides':len(names)}
 elif ext in {'.txt','.md','.csv','.eml'}:
  raw=path.read_bytes()
  for encoding in ['utf-8-sig','gb18030','latin1']:
   try:text=raw.decode(encoding);break
   except UnicodeDecodeError:pass
  lines=text.splitlines();units={'lines':len(lines)}
 else:status='unsupported'
 text='\n'.join(lines).replace('\x00','')
 if len(text)>limit:status='partial';text=text[:limit]
 return {'text':text,'status':status,'units':units,'chars':len(re.sub(r'\s','',text))}

def family(name,text,ext):
 name=re.sub(r'[_-]+',' ',name)
 extra=[('G15',r'DD Report|DDR\s*\d|Legal Due Diligence|LP DD|法律.*意见|项目背景|项目.*说明|尽调.*(?:报告|问卷)|材料提供范围'),
  ('G02',r'政策|议案|表决票|会议纪要|投资.*委员会'),
  ('G01',r'Certificate of|受益.*所有人|Certification|冻结记录'),
  ('G12',r'审核.*意见|问询回复|受理通知|处罚决定|办理.*记录|补充法律意见.*问询'),
  ('G11',r'发行.*预案|发行.*报告|股票.*公告'),
  ('G14',r'核对表|安排表|数据表|分配表|Chart|Cap Table|财务模型|Financial Model'),
  ('G03',r'Loan|Mezzanine|Debenture|Intercreditor|Subscription|Share Purchase|Security|Pledge')]
 for code,rx in extra:
  if re.search(rx,name,re.I):return code,'filename-rule'
 if re.search(r'公众号|网页.*存档|页面存档|年报|年度报告|预案|发行.*公告',name):return 'G11','filename-rule'
 if re.search(r'登记.*(?:信息|申请|草稿)|办理.*申请',name):return ('G12' if '申请' in name else 'G01'),'filename-rule'
 if re.search(r'ENF\s*\d|指标|治理席位表|ENFORCEMENT.*CHART|状态支持文件|核对表',name,re.I):return 'G14','filename-rule'
 if re.search(r'盈利预测.*说明|财务.*分析',name):return 'G07','filename-rule'
 if re.search(r'第[一二三四五六七八九十]+批.*出口',name):return 'G04','filename-rule'
 for code,rx in RULES:
  if re.search(rx,name,re.I):return code,'filename-rule'
 if ext in {'.png','.jpg','.jpeg'}:return 'G09','format-rule'
 # Content fallback is deliberately narrow; unrecognized documents stay reviewable.
 head='\n'.join(line for line in text[:2200].splitlines() if not re.search(r'合成案例|仅供|不替代|不构成|不代表|仅用于',line))[:1100]
 for code,rx in RULES:
  if re.search(rx,head,re.I):return code,'body-rule'
 if ext in {'.xlsx','.csv'}:return 'G14','table-format-rule'
 return 'G14','unclassified-fallback'

def exclude_reason(name,text):
 title=re.sub(r'[_-]+',' ',Path(name).stem)
 title=re.sub(r'^(?:R\s*\d+\s*)+','',title,flags=re.I).strip()
 # Business/publicity posts remain G11. Only commentary or legal research is excluded.
 if re.search(r'公众号.*(?:分析|解读|评析)|法律研究|法源汇编|法规.*(?:摘|节|文本|规则)|法条.*摘|实务文章|判例汇编|Statutory Extract|Legal Research|statutes playbook|一文拆清',title,re.I):return '法律法规或公开法律分析'
 if re.search(r'监管规则适用指引|证券期货法律适用意见|首发业务.*解答|^中华人民共和国.*(?:法|条例).*\d{6,}|^最高人民法院.*解释',title):return '规范及监管通用指引'
 if re.search(r'^(?:中华人民共和国|上海市|北京市|深圳市|欧盟).*(?:法|条例|规定|办法|指令|规则|决定)(?:\s*\d.*)?$',title) and not re.search(r'公司|项目|内部|会议|处罚|回执|审批|申请',title.replace('公司法','')):return '规范原文及其摘录'
 if re.search(r'^(?:L\d+\s+|Regulation \d|Procedural Regulation|GDPR\b|BVI FMSA|.*(?:法|条例)\s*\d{6,})',title,re.I):return '规范或通用法律背景'
 if re.search(r'最高人民法院.*(?:解释|规定)|出口退税率',title):return '规范及政策目录'
 first=text[:1800]
 if '官方发布页面' in first and re.search(r'法|条例|规定|办法|指南|解释|规则',first.splitlines()[0]):return '官方规范文本及通用指引'
 if re.search(r'第[一二三四五六七八九十]+条',first) and re.search(r'(?:中华人民共和国|人民政府|常务委员会).*(?:公布|通过|修订|施行)',first) and not re.search(r'本(?:公司|项目|协议)|甲方|乙方|访谈',first):return '规范原文文本层识别'
 if re.search(r'BVI.*(?:Penalties|Regulatory Risk Analysis)|Five Articles Antitrust Analysis',title,re.I):return '通用法律分析背景'
 return None

def refine(out,data):
 groups=collections.defaultdict(list); parent={m['id']:m['id'] for m in data['items']}; fingerprints={}
 def find(x):
  while parent[x]!=x:parent[x]=parent[parent[x]];x=parent[x]
  return x
 for m in data['items']:
  text=(out/m['text_file']).read_text();code,basis=family(m['name'],text,m['extension']);reason=exclude_reason(m['name'],text)
  m.update(family=code,family_label=FAMILIES[code],classification_basis=basis,disposition='excluded' if reason else 'included',exclusion_reason=reason)
  # Shared boilerplate is recorded as a template family, without discarding versions.
  normalized=re.sub(r'\d+','0',text.lower());tokens=re.findall(r'[a-z]{2,}|[\u4e00-\u9fff]{2,}',normalized)
  shingles=set()
  for token in tokens:
   if re.fullmatch(r'[\u4e00-\u9fff]+',token):shingles.update(token[i:i+3] for i in range(0,len(token)-2,2))
   else:shingles.add(token)
  weights=[0]*64
  for token in sorted(shingles)[:12000]:
   number=int.from_bytes(hashlib.blake2b(token.encode(),digest_size=8).digest(),'big')
   for bit in range(64):weights[bit]+=1 if number>>bit&1 else -1
  fp=sum((1<<bit) for bit,value in enumerate(weights) if value>=0)
  fingerprints[m['id']]=fp
  if m['chars']>=500 and len(shingles)>=25:
   candidates=set()
   for band in range(8):candidates.update(groups[(code,band,(fp>>(band*8))&255)])
   for other in candidates:
    if (fp^fingerprints[other]).bit_count()<=6:parent[find(m['id'])]=find(other)
   for band in range(8):groups[(code,band,(fp>>(band*8))&255)].append(m['id'])
 counts=collections.Counter(find(m['id']) for m in data['items'])
 for m in data['items']:
  m['template_group']=find(m['id']);m['template_group_size']=counts[find(m['id'])]
 included=[m for m in data['items'] if m['disposition']=='included'];stats=data['stats']
 stats.update(included=len(included),excluded=len(data['items'])-len(included),
  domains={d:sum(d in m['domains'] for m in included) for d in DOMAIN.values()},
  families=dict(collections.Counter(m['family'] for m in included)),formats=dict(collections.Counter(m['extension'] for m in included)),
  extraction=dict(collections.Counter(m['status'] for m in included)),short_under_1200=sum(m['chars']<1200 for m in included),
  classification_pending=sum(m['classification_basis']=='unclassified-fallback' for m in included),
  similar_template_groups=sum(n>1 for n in counts.values()),similar_template_members=sum(n for n in counts.values() if n>1))
 dump(out/'catalog.json',data)
 return stats

def features(text):
 patterns={'routine':r'例会|排班|出差|会议室|维护窗口|值班|normal.course|business.as.usual',
 'version':r'旧版|历史稿|修订|替换|版本|version|revised|supersed',
 'missing':r'待补|未提供|尚未收到|缺附|未取得|not.provided|missing|pending',
 'correction':r'冲正|撤销|重发|更正|退回|重试|reversal|retry|correct',
 'scope':r'仅限|不包括|截止|截至|范围|subject.to|limited.to|cut.off',
 'oral':r'我记得|好像|印象|这个|当时|其实|先说|I.think|as.far.as.I'}
 return {k:len(re.findall(rx,text,re.I)) for k,rx in patterns.items()}

def main(args):
 root=Path(args.workspace).resolve(); out=Path(args.output).resolve()
 if root/'inbox' not in out.parents:raise SystemExit('素材库须位于工作目录 inbox/ 下')
 if args.refine_only:
  data=json.loads((out/'catalog.json').read_text());stats=refine(out,data)
  report=json.loads((out/'import-report.json').read_text());report['stats']=stats;report['excluded']=[{'id':m['id'],'name':m['name'],'reason':m['exclusion_reason']} for m in data['items'] if m['disposition']=='excluded'];dump(out/'import-report.json',report)
  print(json.dumps(stats,ensure_ascii=False,indent=2));return
 if out.exists() and any(out.iterdir()):raise SystemExit('请使用新的空目录，避免覆盖已有库')
 out.mkdir(parents=True,exist_ok=True)
 for name in ['originals','texts']:(out/name).mkdir()
 plan=json.loads(Path(args.packages).read_text()) if args.packages else []
 if not isinstance(plan,list):raise ValueError('包清单须为数组')
 material={}; errors=[]; total=0

 def ingest(data,name,source):
  nonlocal total
  ext=Path(name).suffix.lower();total+=1
  if ext not in ALLOWED or name.startswith('._'):return
  reason=None
  sha=hashlib.sha256(data).hexdigest()
  if sha in material:
   if source not in material[sha]['sources']:material[sha]['sources'].append(source)
   material[sha]['domains']=sorted(set(material[sha]['domains']+source['domains']))
   return
  target=out/'originals'/(sha+ext);target.write_bytes(data)
  try:content=extract(target)
  except Exception as e:content={'text':'','chars':0,'status':'error','units':{}};errors.append({'id':sha,'error':str(e)[:250]})
  text=content.pop('text');(out/'texts'/(sha+'.txt')).write_text(text)
  code,basis=family(name,text,ext);f=features(text)
  normalized=re.sub(r'\s+','',text).lower()
  normalized=re.sub(r'\d+','0',normalized)
  shape=hashlib.sha256(normalized.encode()).hexdigest() if normalized else None
  material[sha]={'id':sha,'sha256':sha,'name':name,'extension':ext,'bytes':len(data),
   'original':'originals/'+target.name,'text_file':'texts/'+sha+'.txt','sources':[source],
   'domains':source['domains'],'family':code,'family_label':FAMILIES[code],
   'classification_basis':basis,'classification_review':'automatic','disposition':'excluded' if reason else 'included',
   'exclusion_reason':reason,'authenticity':'来源于本地案例Reference；未鉴定真实性',**content,
   'features':f,'shape_hash':shape,'excerpt':text[:1800],
   'native':ext in {'.docx','.pdf','.xlsx','.xls','.doc','.jpg','.jpeg','.png','.pptx'}}

 for i,source in enumerate(plan,1):
  path=Path(source['path'])
  try:
   with zipfile.ZipFile(path) as outer:
    payload=io.BytesIO(outer.read(source['nested'])) if source.get('nested') else path
    with zipfile.ZipFile(payload) as z:
     names=[n for n in z.namelist() if not n.endswith('/') and not n.startswith('__MACOSX/') and re.search(r'(?:^|/)(?:data|references)/[^/]+$',n)]
     for name in names:
      info=z.getinfo(name)
      if info.file_size>80_000_000:errors.append({'source':str(path),'member':name,'error':'单件超过80MB，未导入'});continue
      ingest(z.read(name),Path(name).name,{**source,'member':name})
  except Exception as e:errors.append({'source':str(path),'error':str(e)[:250]})
  if i%5==0:print(f'已处理 {i}/{len(plan)} 个包；{len(material)} 个独立原件',flush=True)
 items=list(material.values());groups=collections.defaultdict(list)
 for m in items:
  if m['shape_hash']:groups[m['shape_hash']].append(m['id'])
 for m in items:m['similar_ids']=[i for i in groups[m['shape_hash']] if i!=m['id']] if m['shape_hash'] else []
 included=[m for m in items if m['disposition']=='included']
 stats={'source_packages':len(plan),'source_cases':len({s['case_id'] for s in plan}), 'reference_occurrences':total,
  'unique_originals':len(items),'included':len(included),'excluded':len(items)-len(included),
  'exact_duplicates_merged':sum(max(0,len(m['sources'])-1) for m in items),
  'domains':{d:sum(d in m['domains'] for m in included) for d in DOMAIN.values()},
  'families':dict(collections.Counter(m['family'] for m in included)),
  'formats':dict(collections.Counter(m['extension'] for m in included)),
  'extraction':dict(collections.Counter(m['status'] for m in included)),
  'short_under_1200':sum(m['chars']<1200 for m in included),'errors':len(errors)}
 data={'schema_version':VERSION,'created_on':date.today().isoformat(),'families':FAMILIES,'stats':stats,'items':items}
 stats=refine(out,data)
 dump(out/'import-report.json',{'stats':stats,'sources':plan,'excluded':[{'id':m['id'],'name':m['name'],'reason':m['exclusion_reason']} for m in items if m['disposition']=='excluded'],'errors':errors,
  'notes':['仅导入候选data/references直接子文件；排除solution、Gold、rubrics、任务指令及environment重复件。',
  '分类和法律资料排除为规则初筛，需人工复核；未声明全部为真实业务原件。',
  '相似组仅为去空白与数字后的全文相同，不等同法律或语义相同；不同内容原件均保留。',
  'PDF仅提取文本层；扫描件和图片保留原件并标记未OCR。超限正文保留完整原件，索引标记partial。']})
 print(json.dumps(stats,ensure_ascii=False,indent=2),flush=True)

if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--packages');parser.add_argument('--workspace',required=True);parser.add_argument('--output',required=True);parser.add_argument('--refine-only',action='store_true')
 main(parser.parse_args())
