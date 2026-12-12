"""Locally OCR explicitly selected scan pages; keep immutable originals intact."""
import argparse,hashlib,importlib.util,json,re,subprocess
from pathlib import Path
spec=importlib.util.spec_from_file_location('reference_import',Path(__file__).with_name('import-nonlit-library.py'))
base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)

def enrich(root,plan,executable,work):
 data=json.loads((root/'catalog.json').read_text());by_id={m['id']:m for m in data['items']};report=[]
 for request in json.loads(plan.read_text())['items']:
  matches=[m for m in data['items'] if m['id'].startswith(request['id'])]
  if len(matches)!=1:raise ValueError('OCR原件ID无效或不唯一')
  m=matches[0];pages=request['pages']
  if not pages or len(pages)>60 or any(not isinstance(p,int) or p<1 or p>300 for p in pages) or len(set(pages))!=len(pages):raise ValueError('OCR页码无效')
  original=root/m['original']
  if hashlib.sha256(original.read_bytes()).hexdigest()!=m['sha256']:raise ValueError('原件哈希不符')
  if m['status'] not in ['needs_ocr','image_only','ocr_partial','ocr_reviewed_partial']:raise ValueError('仅对扫描或图像原件进行OCR，不覆盖已有文本层')
  folder=work/m['id'];folder.mkdir(parents=True,exist_ok=True);chunks=[]
  for page in sorted(pages):
   target=folder/('page-'+str(page))
   if m['extension']=='.pdf':
    subprocess.run(['/opt/homebrew/bin/pdftoppm','-f',str(page),'-l',str(page),'-scale-to','2000','-singlefile','-png',str(original),str(target)],check=True,capture_output=True,timeout=60);image=target.with_suffix('.png')
   elif m['extension'] in ['.png','.jpg','.jpeg']:image=original
   else:raise ValueError('OCR仅支持PDF或图像')
   result=subprocess.run([str(executable.resolve()),str(image)],check=True,capture_output=True,text=True,timeout=60)
   text=json.loads(result.stdout)['text'];chunks.append('[OCR页 '+str(page)+']\n'+text)
  dest=root/m['text_file'];old=dest.read_text()
  backup=folder/'text-before-ocr.txt'
  if not backup.exists():backup.write_text(old)
  text='\n\n'.join(chunks);dest.write_text(text)
  m.update(status='ocr_partial',chars=len(re.sub(r'\s','',text)),excerpt=text[:1800],features=base.features(text),
   text_provenance={'method':'Apple Vision local OCR','pages':sorted(pages),'review':'unreviewed OCR; selected writing quotes require separate review','original_sha256':m['sha256']})
  m['units']={**m['units'],'ocr_pages':sorted(pages)}
  report.append({'id':m['id'],'name':m['name'],'pages':pages,'chars':m['chars'],'image_directory':str(folder)})
  print('OCR',m['name'],pages,m['chars'],flush=True)
 included=[m for m in data['items'] if m['disposition']=='included']
 from collections import Counter
 data['stats']['extraction']=dict(Counter(m['status'] for m in included));data['stats']['short_under_1200']=sum(m['chars']<1200 for m in included)
 base.dump(root/'catalog.json',data);base.dump(work/'ocr-report.json',{'items':report});return report

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--library',required=True,type=Path);p.add_argument('--plan',required=True,type=Path);p.add_argument('--executable',required=True,type=Path);p.add_argument('--work',required=True,type=Path);a=p.parse_args();enrich(a.library,a.plan,a.executable,a.work)
