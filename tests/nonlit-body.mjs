import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import JSZip from 'jszip';
import sharp from 'sharp';
import {DOMParser} from '@xmldom/xmldom';
import {loadAuthoringCorpus} from '../tools/nonlit-authoring.mjs';
import {nonlitLibraryPlugin} from '../tools/nonlit-library-server.mjs';
import {newProject} from '../online/nonlit/model.js';
import {cleanFacts} from '../online/nonlit/body-facts.js';
import {composeBodyPack,composeBodyBatch,bodyBatchRequest} from '../online/nonlit/body-compose.js';
import {validateRequest,validateDocument,renderMaterial} from '../online/shared/adapters.js';
import {BatchRunner,MemoryStore} from '../online/shared/batch.js';
import {cleanPack,exportPack} from '../online/nonlit/export.js';
import {businessFile} from '../online/business/model.js';

const root=JSON.parse(await fs.readFile(new URL('../local_data/nonlit-library-location.json',import.meta.url),'utf8')).root;
const corpus=await loadAuthoringCorpus(root),out=new URL('../work/body-qa/',import.meta.url);await fs.mkdir(out,{recursive:true});
assert(corpus.units.length>=50);assert(new Set(corpus.units.map(u=>u.source_id)).size>=12);
const packs=[];
for(const domain of ['ma','finance','compliance'])for(const variant of ['manufacturing','software']){
 const p={...newProject(domain),id:'qa-body-'+domain+'-'+variant,variant};
 const a=await composeBodyPack(p,corpus,{edition:1}),b=await composeBodyPack(p,corpus,{edition:2});
 assert.deepEqual(cleanPack(JSON.parse(JSON.stringify(a))),a);assert.equal(a.generation.facts_hash,b.generation.facts_hash);assert.deepEqual(a.facts,b.facts);
 assert(a.documents.every(d=>JSON.stringify(d).includes(p.company)||d.kind==='email'));
 assert(a.documents.filter(d=>d.kind==='ledger'&&!d.id.endsWith('-index')).every(d=>d.rows.length<=a.facts.records.length));
 assert.equal(a.documents.find(d=>d.kind==='interview').dialogue.length,a.facts.records.length);
 for(const d of a.generation.documents)for(const trace of d.fragments){const record=a.facts.records.find(r=>r.id===trace.record_id),unit=corpus.units.find(u=>u.id===trace.unit_id);assert(unit.statuses.includes('*')||unit.statuses.includes(record.status));}
 const emailTraces=a.generation.documents.find(d=>d.document_id.endsWith('-email')).fragments;
 assert.equal(new Set(emailTraces.map(t=>t.unit_id)).size,emailTraces.length,'同一邮件串优先采用不同写法');
 assert(a.documents.find(d=>d.kind==='email').messages.every(m=>!m.deliveryRecord));
 for(const d of a.generation.documents)for(const trace of d.fragments)if(trace.record_id==='OPS-06')assert.notEqual(trace.unit_id,'U016');
 const raw=JSON.stringify(a.documents);assert(!corpus.forbidden_literals.some(x=>raw.includes(x))&&!raw.includes('{{'));
 if(domain==='finance'){
  const response=a.documents.find(d=>d.id.endsWith('-response')),position=response.blocks.findIndex(b=>b.type==='heading'&&b.text.startsWith('CF-04 '));
  assert(position>=0);assert(!/合同额度|分次提款|同一合同号/.test(response.blocks[position+1].text),'经营回款事项不得套借款额度写法');
 }
 const request=bodyBatchRequest(a);assert.deepEqual(await validateRequest(request),[]);
 const tampered=structuredClone(request);tampered.documents[0].payload.authoring.facts.records[0].amount+=100;assert((await validateRequest(tampered)).some(e=>e.message.includes('事实')));
 const textTampered=structuredClone(request);textTampered.documents[0].payload.document.blocks.push({type:'paragraph',text:'未记录的人工改动'});assert((await validateRequest(textTampered)).some(e=>e.message.includes('正文')));
 packs.push(a);
}
console.log('PASS 三门类×两场景：逐段原件出处、无来源主体串入、按事项成文、跨轮冻结事实一致及批量防篡改');

const first=packs[0],trace=first.generation.documents.find(d=>d.document_id.endsWith('-interview')).fragments[0],changed=structuredClone(corpus);
const zeroFacts=structuredClone(packs[2].facts);zeroFacts.records.find(r=>r.topic==='debt').amount=0;
const zeroPack=await composeBodyPack(packs[2].project,corpus,{facts:zeroFacts,keys:['debts']});assert.equal(zeroPack.documents[0].rows.find(r=>r.id==='DB-02').amount,0);
changed.units.find(u=>u.id===trace.unit_id).pattern+=' 此项另按{{record_id}}回查。';
const rewritten=await composeBodyPack(first.project,changed,{edition:1,facts:first.facts});
assert.notEqual(JSON.stringify(rewritten.documents.find(d=>d.kind==='interview')),JSON.stringify(first.documents.find(d=>d.kind==='interview')));assert.equal(first.generation.facts_hash,rewritten.generation.facts_hash);
const fewer={...first.facts,records:first.facts.records.slice(0,2)};
const two=await composeBodyPack(first.project,corpus,{edition:1,facts:fewer,keys:['interview','email','request']});assert.equal(two.documents.find(d=>d.kind==='interview').dialogue.length,2);assert.equal(two.documents.find(d=>d.kind==='email').messages.length,2);
assert.throws(()=>cleanFacts({...first.facts,records:[first.facts.records[0],first.facts.records[0]]},first.project),/重复/);
assert.throws(()=>cleanFacts({...first.facts,project_id:'OTHER'},first.project),/编号/);
assert.throws(()=>cleanFacts({...first.facts,records:[{...first.facts.records[0],date:'2026-02-30'}]},first.project),/日期/);
await assert.rejects(()=>composeBodyPack(first.project,{hash:corpus.hash,units:[]}),/正文素材/);
const cases=[packs[0],packs[2],packs[4]].map(p=>({project:p.project,facts:p.facts,options:{edition:1}}));
const input={schema_version:'nonlit-compose-batch/2',batch_id:'qa-body-three-cases',name:'三案正文合成验收',cases};
const bulk=await composeBodyBatch(input,corpus);assert.equal(bulk.batch.documents.length,30);assert.deepEqual(await validateRequest(bulk.batch),[]);
await assert.rejects(()=>composeBodyBatch({...input,cases:[{project:cases[0].project},{project:cases[1].project}]},corpus),/逐案/);
const duplicateProject={...cases[0].project,id:'another-qa-case',company:'另一家示例公司'};
await assert.rejects(()=>composeBodyBatch({...input,cases:[cases[0],{project:duplicateProject,facts:{...cases[0].facts,project_id:duplicateProject.id}}]},corpus),/事实事项完全相同/);
await fs.writeFile(new URL('direct-batch-input.json',out),JSON.stringify(input,null,2));await fs.writeFile(new URL('frozen.batch.json',out),JSON.stringify(bulk.batch,null,2));
console.log('PASS 改写法会实际改变正文、少事项不补齐、多case直接编译及换名复制事实拦截');

const richFacts=structuredClone(first.facts),record=richFacts.records.find(r=>r.topic==='scope');
record.materials=[{id:'MAT-QA-1',name:'设备清单附页.pdf',date:record.date,version:'补交副本',status:'partial',excerpt:'A区租入设备按保管清单管理；附页缺签收页。'},
 {id:'MAT-QA-2',name:'原始签收页.pdf',date:null,version:'',status:'missing',excerpt:''}];
record.history=[{id:'H-QA-1',date:record.date,actor:'资产经办',action:'补交扫描附页',detail:'维持原编号，签收页待档案员查找。'}];
const rich=await composeBodyPack(first.project,corpus,{facts:richFacts,keys:['request','response','interview','assets','handover']});
assert.deepEqual(cleanPack(rich).facts,richFacts);
assert(rich.documents.find(d=>d.id.endsWith('-request')).blocks.some(b=>b.type==='table'&&JSON.stringify(b).includes('MAT-QA-2')));
assert(JSON.stringify(rich.documents.find(d=>d.id.endsWith('-response'))).includes('维持原编号，签收页待档案员查找。'));
const richLedger=rich.documents.find(d=>d.id.endsWith('-assets'));assert.equal(richLedger.rows.length,richFacts.records.filter(r=>['scope','rights','ordinary'].includes(r.topic)).length);assert(richLedger.rows.find(r=>r.id===record.id).materials.includes('设备清单附页.pdf'));
assert.notEqual(first.generation.facts_hash,rich.generation.facts_hash);assert.deepEqual(await validateRequest(bodyBatchRequest(rich)),[]);
const badRich=structuredClone(richFacts);badRich.records[0].materials[1].excerpt='不能凭空取得的正文';assert.throws(()=>cleanFacts(badRich,first.project),/未取得/);
const badDate=structuredClone(richFacts);badDate.records[0].history[0].date='2026-02-30';assert.throws(()=>cleanFacts(badDate,first.project),/动作日期/);
const repeatedMaterial=structuredClone(richFacts);repeatedMaterial.records[1].materials=[richFacts.records[0].materials[0]];assert.throws(()=>cleanFacts(repeatedMaterial,first.project),/材料编号/);
const blankSupport=await composeBodyPack(first.project,corpus,{facts:first.facts,keys:['assets']});assert(!blankSupport.documents[0].columns.some(c=>c.key==='materials'));
console.log('PASS 原件版本/摘录与历史动作按文种进入正文；无原始记录时不补造；跨文书冻结与无效输入拦截');

const temp=await fs.mkdtemp(path.join(os.tmpdir(),'body-source-test-'));
try{
 await fs.mkdir(path.join(temp,'authoring'));await fs.mkdir(path.join(temp,'texts'));
 const catalog=JSON.parse(await fs.readFile(path.join(root,'catalog.json'),'utf8'));
 await fs.writeFile(path.join(temp,'catalog.json'),JSON.stringify(catalog));
 const units=JSON.parse(await fs.readFile(path.join(root,'authoring/writing-units.json'),'utf8'));units.units[0].quote='This original text is not present.';
 await fs.writeFile(path.join(temp,'authoring/writing-units.json'),JSON.stringify(units));
 for(const id of new Set(corpus.units.map(u=>u.source_id)))await fs.copyFile(path.join(root,'texts',id+'.txt'),path.join(temp,'texts',id+'.txt'));
 await assert.rejects(()=>loadAuthoringCorpus(temp),/定位失效/);
}finally{await fs.rm(temp,{recursive:true,force:true});}

let middleware;nonlitLibraryPlugin({root}).configureServer({middlewares:{use(fn){middleware=fn;}}});
const server=http.createServer((req,res)=>middleware(req,res,()=>{res.statusCode=404;res.end();}));await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{const url='http://127.0.0.1:'+server.address().port+'/__nonlit_library/compose';const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});assert.equal(response.status,200);assert.equal((await response.json()).batch.documents.length,30);assert.equal((await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.invalid'},body:JSON.stringify(input)})).status,403);}finally{await new Promise(r=>server.close(r));}
console.log('PASS 原文定位失效即停止；本地HTTP单案/多案正文入口与异源拒绝');

const font=await fs.readFile(new URL('../online/public/fonts/NotoSansSC-Regular.ttf',import.meta.url));
const dependencies={Parser:DOMParser,fontLoader:async()=>font.toString('base64'),rasterize:async p=>'data:image/png;base64,'+(await sharp(Buffer.from(p.svg)).png().toBuffer()).toString('base64')};
const sample=packs[2],request=bodyBatchRequest(sample,['interview','email','debts']),store=new MemoryStore(),runner=new BatchRunner({store,render:d=>renderMaterial(d,dependencies),validate:validateDocument});
await runner.stage(request);const result=await runner.run(request.batch_id);assert.equal(result.status,'succeeded');
const candidate=await runner.package(request.batch_id,'candidate'),records=await runner.package(request.batch_id,'authoring');
const rz=await JSZip.loadAsync(await records.blob.arrayBuffer());assert(rz.file('非诉正文来源与事实.json'));
await fs.writeFile(new URL('batch-native-candidate.zip',out),Buffer.from(await candidate.blob.arrayBuffer()));await fs.writeFile(new URL('batch-authoring-records.zip',out),Buffer.from(await records.blob.arrayBuffer()));
for(const d of sample.documents.filter(d=>['interview','email'].includes(d.kind)))await fs.writeFile(new URL('body-'+d.kind+'.docx',out),Buffer.from(await (await businessFile(d,'docx')).arrayBuffer()));
const full=await exportPack(sample,undefined,{...dependencies,includeModel:true});await fs.writeFile(new URL('body-finance-full.zip',out),Buffer.from(await full.blob.arrayBuffer()));await fs.writeFile(new URL('finance-body-plan.json',out),JSON.stringify(sample,null,2));
console.log('PASS 实际批量runner制作Word/PDF/Excel、原生ZIP及独立事实来源包；完整融资包18制件');
