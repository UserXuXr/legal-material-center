import contextlib,hashlib,importlib.util,io,json,tempfile,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('increment',Path(__file__).resolve().parents[1]/'tools/append-nonlit-library.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)

class Increment(unittest.TestCase):
 def test_append_is_idempotent_and_preserves_originals_reviews_and_versions(self):
  with tempfile.TemporaryDirectory() as temp:
   p=Path(temp);root=p/'inbox/library';root.mkdir(parents=True)
   for d in ['originals','texts']:(root/d).mkdir()
   data={'schema_version':'nonlit-library/1','created_on':'2026-12-11','families':module.base.FAMILIES,'stats':{'source_packages':0,'source_cases':0,'reference_occurrences':0,'unique_originals':0,'exact_duplicates_merged':0},'items':[]}
   (root/'catalog.json').write_text(json.dumps(data));(root/'annotations.json').write_text('{"manual":"keep"}')
   first=p/'银行还款明细.txt';first.write_text('还款记录\n付款与到账分别登记。');same=p/'银行还款明细_副本.txt';same.write_bytes(first.read_bytes())
   def row(f):return {'path':str(f),'domains':['finance'],'case_id':'EXAMPLE','case_name':'测试','collection':'新增非诉业务样本_测试'}
   manifest=p/'manifest.json';manifest.write_text(json.dumps({'files':[row(first),row(same)]}))
   with contextlib.redirect_stdout(io.StringIO()):report=module.append(root,manifest)
   self.assertEqual(len(report['added']),1);self.assertEqual(len(report['linked_existing']),1)
   original=next((root/'originals').iterdir());raw=original.read_bytes();self.assertEqual(hashlib.sha256(raw).hexdigest(),original.stem)
   with contextlib.redirect_stdout(io.StringIO()):again=module.append(root,manifest)
   self.assertEqual(again['added'],[]);self.assertEqual(again['linked_existing'],[])
   self.assertEqual((root/'annotations.json').read_text(),'{"manual":"keep"}');self.assertEqual(original.read_bytes(),raw)
   first.write_text('修订后的还款记录\n补回银行回单。')
   with contextlib.redirect_stdout(io.StringIO()):changed=module.append(root,manifest)
   self.assertEqual(len(changed['added']),1);self.assertEqual(len(list((root/'originals').iterdir())),2)
   self.assertEqual(original.read_bytes(),raw)

if __name__=='__main__':unittest.main()
