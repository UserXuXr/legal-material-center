// Explicit, manual release step. Never run this against a private library in CI.
import fs from 'node:fs/promises';
import {loadAuthoringCorpus} from './nonlit-authoring.mjs';
const root=process.argv[2];
if(!root)throw Error('请指定已经复核的本地库');
const corpus=await loadAuthoringCorpus(root);
const rows=corpus.units.map(({kinds,voice,topics,domains,statuses,pattern,match_any})=>{
  const row={kinds,voice,topics,domains,statuses,pattern,...(match_any?{match_any}:{})};
  const text=JSON.stringify(row).replaceAll(' / ',' ');
  if(/[0-9@/\\]|有限公司|股份公司/.test(text.replaceAll('\\n','')))throw Error('疑似身份或来源信息，请复核脱敏写法');
  return row;
});
const output='[\n'+rows.map(row=>'  '+JSON.stringify(row)).join(',\n')+'\n]\n';
for(const secret of [...corpus.forbidden_literals,...corpus.units.flatMap(u=>[u.source_name,u.source_id,u.quote_sha256,...(u.quote.length>=10?[u.quote]:[])])]){
 if(secret&&output.includes(secret))throw Error('疑似包含来源原文、主体或定位信息，已停止导出');
}
await fs.mkdir('work/pages',{recursive:true});
await fs.writeFile('work/pages/writing.json',output);
console.log('待审阅的公开写法',rows.length,'请核对后手动更新 online/nonlit/writing.json');
