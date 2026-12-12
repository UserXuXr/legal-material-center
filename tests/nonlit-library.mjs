import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {createHash} from 'node:crypto';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';
import sharp from 'sharp';
import {DOMParser} from '@xmldom/xmldom';
import {nonlitLibraryPlugin} from '../tools/nonlit-library-server.mjs';
import {newProject,batchRequest} from '../online/nonlit/model.js';
import {buildLibraryPack,documentChars,cleanGeneration} from '../online/nonlit/synthesis.js';
import {cleanPack,exportPack} from '../online/nonlit/export.js';
import {businessFile} from '../online/business/model.js';
import {businessPages} from '../online/business/pages.js';
import {validateRequest} from '../online/shared/adapters.js';

const dir=await fs.mkdtemp(path.join(os.tmpdir(),'nonlit-library-test-'));
await fs.mkdir(path.join(dir,'originals'));await fs.mkdir(path.join(dir,'texts'));
const bytes=Buffer.from('test original bytes'),id=createHash('sha256').update(bytes).digest('hex');
await fs.writeFile(path.join(dir,'originals',id+'.docx'),bytes);await fs.writeFile(path.join(dir,'texts',id+'.txt'),'正文开头\n'+'常规内容'.repeat(500)+'\nNEEDLE_AT_END');
const item={id,sha256:id,name:'章程样本.docx',original:'originals/'+id+'.docx',text_file:'texts/'+id+'.txt',extension:'.docx',bytes:bytes.length,domains:['finance','ma'],family:'G02',chars:2000,status:'ok',native:true,disposition:'included',units:{tables:1,paragraphs:20},features:{routine:1},shape_hash:id,template_group:id,similar_ids:[],sources:[{case_name:'测试项目'}]};
await fs.writeFile(path.join(dir,'catalog.json'),JSON.stringify({schema_version:'nonlit-library/1',created_on:'2026-12-11',stats:{included:1},families:{G02:'制度决议',G05:'访谈'},items:[item]}));
function serve(){let middleware;nonlitLibraryPlugin({root:dir}).configureServer({middlewares:{use(fn){middleware=fn;}}});return http.createServer((req,res)=>middleware(req,res,()=>{res.statusCode=404;res.end();}));}
let server=serve();await new Promise(r=>server.listen(0,'127.0.0.1',r));let base='http://127.0.0.1:'+server.address().port+'/__nonlit_library/';
try{
 assert.equal((await (await fetch(base+'materials?q=NEEDLE_AT_END')).json()).total,1);
 assert.equal((await (await fetch(base+'profiles?domain=finance')).json()).profiles.length,1);
 assert.deepEqual(Buffer.from(await (await fetch(base+'original/'+id)).arrayBuffer()),bytes);
 assert.equal((await fetch(base+'material/'+id,{headers:{Origin:'https://example.invalid'}})).status,403);
 assert.equal((await fetch(base+'review/'+id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({family:'WRONG'})})).status,400);
 assert.equal((await fetch(base+'review/'+id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({domains:[]})})).status,400);
 const review=await fetch(base+'review/'+id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({family:'G02',domains:['finance','ma'],review_status:'avoid',note:'保留原件，停用结构选样'})});assert.equal(review.status,200);
 assert.equal((await (await fetch(base+'profiles')).json()).profiles.length,0);
 await new Promise(r=>server.close(r));server=serve();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port+'/__nonlit_library/';
 assert.equal((await (await fetch(base+'material/'+id)).json()).review_status,'avoid');
 assert.deepEqual(await fs.readFile(path.join(dir,'originals',id+'.docx')),bytes);
}finally{await new Promise(r=>server.close(r));await fs.rm(dir,{recursive:true,force:true});}
console.log('PASS 本地素材检索全文、原件下载、标注重启持久化、停用选样、输入校验及跨站访问拒绝');

const out=new URL('../work/nonlit-library-qa/',import.meta.url);await fs.mkdir(out,{recursive:true});
let profiles;
try{profiles=JSON.parse(await fs.readFile(new URL('../work/library-profiles.json',import.meta.url),'utf8')).profiles;}catch{profiles=Array.from({length:20},(_,i)=>({...item,id:createHash('sha256').update('profile'+i).digest('hex'),name:'结构样本'+i+'.docx',family:['G02','G03','G05','G06','G08','G14'][i%6],domains:['ma','finance','compliance'],similar_group:'group'+i,chars:2800+i*500,review_status:'automatic'}));}
const reports=[];let financePack;
for(const domain of ['ma','finance','compliance'])for(const variant of ['manufacturing','software']){
 const project={...newProject(domain),id:'qa-library-'+domain+'-'+variant,variant};
 const first=buildLibraryPack(project,profiles,{density:'raw',edition:1}),next=buildLibraryPack(project,profiles,{density:'raw',edition:2}),standard=buildLibraryPack(project,profiles,{density:'standard',edition:1});
 assert.deepEqual(cleanPack(JSON.parse(JSON.stringify(first))),first);
 assert.deepEqual(await validateRequest(batchRequest(first)),[]);
 assert.deepEqual(first,buildLibraryPack(project,profiles,{density:'raw',edition:1}));
 assert(first.documents.every(d=>JSON.stringify(d)!==JSON.stringify(next.documents.find(x=>x.id===d.id))||d.id.endsWith('-request')));
 const interview=first.documents.find(d=>d.kind==='interview'),email=first.documents.find(d=>d.kind==='email');
 assert(interview.dialogue.length>=35);assert.equal(email.messages.length,20);assert(new Set(interview.dialogue.map(q=>q.answer)).size===interview.dialogue.length);
 assert(first.documents.filter(d=>d.kind==='ledger').every(d=>d.rows.length>=80));
 assert(documentChars(interview)>documentChars(standard.documents.find(d=>d.kind==='interview')));
 const payload=JSON.stringify(first.documents);for(const original of ['RUNWAY GROWTH CREDIT','BVI FMSA','DD_Report_28_Waste','Mezzanine Lender Due Diligence Questionnaire'])assert(!payload.includes(original));
 assert(payload.includes(project.company));assert(payload.includes('日常')||payload.includes('例会'));assert(payload.includes('撤销'));assert(payload.includes('待补'));
 if(domain==='finance'&&variant==='manufacturing')financePack=first;
 reports.push({domain,variant,documents:first.generation.documents.map(m=>({id:m.document_id,before_chars:m.before_chars,after_chars:m.after_chars,source_id:m.source?.id}))});
}
assert.throws(()=>buildLibraryPack(newProject(),[]),/尚无可用样本/);
assert.throws(()=>cleanGeneration({mode:'injected'}),/无效/);
await fs.writeFile(new URL('length-comparison.json',out),JSON.stringify(reports,null,2));
const ledger=financePack.documents.find(d=>d.id.endsWith('-debts')),xlsx=await businessFile(ledger,'xlsx'),wb=new ExcelJS.Workbook();await wb.xlsx.load(await xlsx.arrayBuffer());assert(wb.worksheets[0].rowCount>=80);
await fs.writeFile(new URL('raw-debts.xlsx',out),Buffer.from(await xlsx.arrayBuffer()));
const interview=financePack.documents.find(d=>d.kind==='interview'),word=await businessFile(interview,'docx');const zip=await JSZip.loadAsync(await word.arrayBuffer());assert((await zip.file('word/document.xml').async('string')).includes('补写的备注'));await fs.writeFile(new URL('raw-interview.docx',out),Buffer.from(await word.arrayBuffer()));
const font=await fs.readFile(new URL('../online/public/fonts/NotoSansSC-Regular.ttf',import.meta.url));
const options={Parser:DOMParser,fontLoader:async()=>font.toString('base64'),rasterize:async p=>'data:image/png;base64,'+(await sharp(Buffer.from(p.svg)).png().toBuffer()).toString('base64')};
const sample=financePack.documents.find(d=>d.id.endsWith('-terms'));assert(businessPages(sample).length>3);
const delivery=await exportPack(financePack,[sample.id],options),bundle=await JSZip.loadAsync(await delivery.blob.arrayBuffer());
assert(bundle.file('制作记录/样本与合成记录.json'));assert(!Object.keys(bundle.files).some(p=>/Reference\/.*\.(md|csv|json)$/.test(p)));assert.equal(JSON.parse(await bundle.file('制作记录/样本与合成记录.json').async('string')).documents.length,1);
await fs.writeFile(new URL('raw-terms.docx',out),Buffer.from(await (await businessFile(sample,'docx')).arrayBuffer()));
await fs.writeFile(new URL('selected-library-material.zip',out),Buffer.from(await delivery.blob.arrayBuffer()));
console.log('PASS 三门类×两场景的长材料、样本轮换、事实隔离、正常业务噪音、原生Office及PDF与交付记录');
