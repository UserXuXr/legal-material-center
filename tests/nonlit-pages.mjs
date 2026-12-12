import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {publicPanelData,publicLibrary,composeInBrowser,topicLabels,kindLabels} from '../online/nonlit/browser-library.js';
import {newProject} from '../online/nonlit/model.js';
import {bodyBatchRequest} from '../online/nonlit/body-compose.js';
import {validateRequest} from '../online/shared/adapters.js';

const original=globalThis.fetch;
globalThis.fetch=()=>{throw Error('Static composition cannot call a service');};
try{
 const corpus=await publicLibrary();
 assert(corpus.units.length>=307);
 const [stats,view]=await publicPanelData();
 assert.equal(stats.writing.units,view.profiles.length);
 assert(view.profiles.some(u=>u.kinds.includes('interview')&&u.match_any?.includes('域名')));
 const rows=JSON.parse(await fs.readFile('online/nonlit/writing.json','utf8'));
 for(const row of rows){
  assert(Object.keys(row).every(k=>['kinds','topics','statuses','domains','match_any','voice','pattern'].includes(k)));
  assert(row.kinds.every(k=>kindLabels[k])&&row.topics.every(k=>topicLabels[k]));
  assert(!/[0-9@/\\]|有限公司|股份公司/.test(JSON.stringify(row).replaceAll(' / ',' ').replaceAll('\\n','')));
 }
 for(const domain of ['ma','finance','compliance']){
  const {pack}=await composeInBrowser({schema_version:'nonlit-compose/2',project:newProject(domain)});
  assert.equal(pack.documents.length,10);
  assert.deepEqual(await validateRequest(bodyBatchRequest(pack)),[]);
  assert(pack.generation.documents.every(d=>d.fragments.every(t=>t.name.startsWith('公开写法 '))));
 }
 for(const name of ['nonlit-body-batch','nonlit-review-batch']){
  const request=JSON.parse(await fs.readFile('online/public/examples/'+name+'.json','utf8'));
  const {batch,quality}=await composeInBrowser(request);
  assert.equal(batch.documents.length,30);
  assert.deepEqual(await validateRequest(batch),[]);
  assert.deepEqual(quality.errors,[]);
  assert.equal(batch.documents.reduce((n,d)=>n+d.formats.length,0),51);
  if(name==='nonlit-review-batch'){
   const doc=id=>batch.documents.find(d=>d.document_id===id).payload.document;
   assert(!doc('dec12-finance-email').messages.find(m=>m.subject.startsWith('FIN-05')).body.includes('进闸'));
   assert(!JSON.stringify(doc('dec12-compliance-response')).includes('项目代码'));
   assert(doc('dec12-finance-email').messages.find(m=>m.subject.startsWith('FIN-04')).body.includes('东堤')||doc('dec12-finance-email').messages.find(m=>m.subject.startsWith('FIN-04')).body.includes('暂停'));
  }
 }
 console.log('PASS 静态版单案、两个三案批次、无网络合成、公开字段与文种核对');
}finally{globalThis.fetch=original;}
