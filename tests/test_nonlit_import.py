"""Classification boundaries found during real import; no case code is run."""
import importlib.util
import unittest
from pathlib import Path

spec=importlib.util.spec_from_file_location('nonlit_import',Path(__file__).resolve().parents[1]/'tools/import-nonlit-library.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)

class ReferenceBoundaries(unittest.TestCase):
 def test_legal_norm_vs_business_records(self):
  self.assertIsNotNone(module.exclude_reason('R-055__监管规则适用指引——发行类第4号.pdf','监管规则适用指引'))
  self.assertIsNotNone(module.exclude_reason('R-002__R02_Agreements_2023.md','# 禁止垄断协议规定\n[官方发布页面](https://www.samr.gov.cn/)\n第一条'))
  self.assertIsNone(module.exclude_reason('R-082__R74 第三十四批出口 医疗器械.txt','2024.9.22\n手抬式担架20架'))
  self.assertEqual(module.family('R-082__R74 第三十四批出口 医疗器械.txt','2024.9.22\n手抬式担架20架','.txt')[0],'G04')

 def test_business_publicity_is_not_legal_commentary(self):
  name='R-055__同业机构公众号页面存档（非本机构文件）.docx'
  self.assertIsNone(module.exclude_reason(name,'股权投资产品宣传及阅读量，内部留存'))
  self.assertEqual(module.family(name,'产品宣传及阅读量','.docx')[0],'G11')
  self.assertIsNotNone(module.exclude_reason('公众号法律解读与实务文章.pdf','法律分析'))

 def test_charter_and_contract_not_law_extracts(self):
  name='R-049__某公司章程_20230817.docx'
  self.assertIsNone(module.exclude_reason(name,'某公司章程\n根据中华人民共和国公司法制定本章程。\n第一条 本公司名称。'))
  self.assertEqual(module.family(name,'第一条 本公司名称','.docx')[0],'G02')
  self.assertEqual(module.family('R-031__sample security agreement.pdf','PLEDGE AGREEMENT','.pdf')[0],'G03')

if __name__=='__main__':unittest.main()
