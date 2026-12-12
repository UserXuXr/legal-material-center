import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import JSZip from 'jszip';
import sharp from 'sharp';
import ExcelJS from 'exceljs';
import {DOMParser} from '@xmldom/xmldom';
import {newProject,buildPack,cleanProject,batchRequest} from '../online/nonlit/model.js';
import {businessFile,businessBlocks,cleanBusiness} from '../online/business/model.js';
import {businessPages,businessPDF} from '../online/business/pages.js';
import {validateRequest,renderMaterial} from '../online/shared/adapters.js';
import {inspectArtifact} from '../online/shared/batch.js';
import {svgTextRuns} from '../online/shared/pdf.js';
import {cleanPack,exportPack} from '../online/nonlit/export.js';
import {calculateFinancing,financingWorkbook} from '../online/nonlit/financing.js';

const out=new URL('../work/nonlit-qa/',import.meta.url);await fs.mkdir(out,{recursive:true});
const font=await fs.readFile(new URL('../online/public/fonts/NotoSansSC-Regular.ttf',import.meta.url));
const dependencies={Parser:DOMParser,fontLoader:async()=>font.toString('base64'),rasterize:async p=>'data:image/png;base64,'+(await sharp(Buffer.from(p.svg)).png().toBuffer()).toString('base64')};
const projects=[];
for(const domain of ['ma','finance','compliance'])for(const variant of ['manufacturing','software']){
 const p={...newProject(domain),id:'qa-'+domain+'-'+variant,variant},pack=buildPack(p);projects.push(pack);
 assert.equal(pack.documents.length,10);
 assert.equal(new Set(pack.documents.map(d=>d.id)).size,10);
 assert.deepEqual(await validateRequest(batchRequest(pack)),[]);
 const interview=pack.documents.find(d=>d.kind==='interview');assert.equal(new Set(interview.dialogue.map(q=>q.answer)).size,16);
 assert.equal(pack.documents.find(d=>d.kind==='email').messages.length,8);
 assert(pack.documents.filter(d=>d.kind==='ledger').every(d=>d.rows.length>=24));
 assert.deepEqual(cleanPack(JSON.parse(JSON.stringify(pack))),pack);
 for(const d of pack.documents){
  const blob=await businessFile(d,'docx'),zip=await JSZip.loadAsync(await blob.arrayBuffer());
  const xml=await zip.file('word/document.xml').async('string');assert(!xml.includes('{{'));assert(xml.includes(p.company));assert(!xml.includes('undefined'));
  if(d.blocks.some(b=>b.type==='table')||d.kind==='ledger')assert(xml.includes('<w:tbl>'));
  if(variant==='manufacturing')await fs.writeFile(new URL(domain+'-'+d.id.split('-').at(-1)+'.docx',out),Buffer.from(await blob.arrayBuffer()));
 }
 const preview=pack.documents.find(d=>d.kind==='nonlit-record');
 for(const page of businessPages(preview))for(const r of svgTextRuns(page.svg,DOMParser))assert(r.y>=0&&(r.y<1070||/^合成案例材料|^\d+ \/ \d+$/.test(r.text)));
 const manifest=batchRequest(pack,[preview.id]);const artifact=(await renderMaterial(manifest.documents[0],dependencies)).find(a=>a.format==='pdf');await inspectArtifact(artifact,manifest.documents[0]);
 if(variant==='manufacturing'){
  await fs.writeFile(new URL(domain+'-request.pdf',out),Buffer.from(await artifact.blob.arrayBuffer()));
  for(const d of pack.documents.filter(d=>d.kind==='ledger'))await fs.writeFile(new URL(domain+'-'+d.id.split('-').at(-1)+'.xlsx',out),Buffer.from(await (await businessFile(d,'xlsx')).arrayBuffer()));
 }
}
console.log('PASS 3个门类×2种场景；60份有效材料、独立问答、原生Word及PDF链路');

const bad=newProject();bad.cutoff='2026-02-30';assert.throws(()=>cleanProject(bad),/日期/);
assert.throws(()=>cleanProject({...newProject(),amount:0}),/金额/);
assert.throws(()=>cleanProject({...newProject(),years:0}),/期间/);
assert.throws(()=>cleanProject({...newProject(),project:'名'.repeat(81)}),/80字/);
assert.throws(()=>batchRequest(projects[0],['absent']),/编号/);
await assert.rejects(()=>exportPack(projects[0],['absent']),/编号/);
const unsafe=structuredClone(projects[0]);unsafe.documents[0].fields.issuer='<script>& " 甲方';
const escaped=await JSZip.loadAsync(await (await businessFile(unsafe.documents[0],'docx')).arrayBuffer());assert((await escaped.file('word/document.xml').async('string')).includes('&lt;script&gt;'));
const long=structuredClone(projects[0].documents[0]);long.blocks=[{type:'table',headers:['编号','长事项'],widths:[1,3],rows:[['LONG-ROW','同一单元格跨页继续。'.repeat(400)]]}];
const pages=businessPages(long);assert(pages.length>2);assert(pages.slice(1).every(p=>p.svg.includes('长事项')));
for(const p of pages)for(const r of svgTextRuns(p.svg,DOMParser))assert(r.y<1070||/^合成案例材料|^\d+ \/ \d+$/.test(r.text));
await fs.writeFile(new URL('long-table-p1.svg',out),pages[0].svg);
await fs.writeFile(new URL('long-table-p2.svg',out),pages[1].svg);
console.log('PASS 无效输入、跨项目编号、转义与长表格续页重复表头');

const fp=projects.find(p=>p.project.domain==='finance').project;
for(const years of [1,5,10])for(const rate of [0,5.2]){
 const p={...fp,years,rate};for(const scenario of [1,2]){
  const m=calculateFinancing(p,scenario);assert.equal(m.years.length,years);assert(Math.abs(m.years.at(-1).closing)<.00001);
  assert(Math.abs(m.years.reduce((n,x)=>n+x.principal,0)-p.amount)<.00001);assert(m.years.every(x=>Number.isFinite(x.dscr)));if(rate===0)assert(m.years.every(x=>x.interest===0));
 }
}
assert(calculateFinancing(fp,2).years[0].dscr<calculateFinancing(fp,1).years[0].dscr);
const fb=await financingWorkbook(fp),book=new ExcelJS.Workbook();await book.xlsx.load(await fb.arrayBuffer());
assert.deepEqual(book.worksheets.map(s=>s.name),['假设输入','偿债测算']);assert.equal(book.getWorksheet('假设输入').getCell('B8').value,1);
assert(book.getWorksheet('假设输入').getCell('B11').formula.includes('CHOOSE'));
assert.equal(book.getWorksheet('偿债测算').getCell('H5').result,fp.amount*fp.rate/100);
assert(Math.abs(book.getWorksheet('偿债测算').getCell('J9').result)<.00001);
await fs.writeFile(new URL('financing-model.xlsx',out),Buffer.from(await fb.arrayBuffer()));
await fs.writeFile(new URL('financing-scenario-expected.json',out),JSON.stringify({base:calculateFinancing(fp,1),downside:calculateFinancing(fp,2)},null,2));
console.log('PASS 融资模型零利率、1/5/10年、压力情景、公式及缓存结果');

const selection=projects[0].documents.slice(0,2).map(d=>d.id),delivery=await exportPack(projects[0],selection,dependencies),zip=await JSZip.loadAsync(await delivery.blob.arrayBuffer());
assert.equal(delivery.artifacts.length,4);assert(!Object.keys(zip.files).some(p=>/\.(md|csv)$/.test(p)));assert(Object.keys(zip.files).filter(p=>/Reference\/.*\.(docx|pdf)$/.test(p)).length===4);
const manifest=JSON.parse(await zip.file('制作记录/文件清单.json').async('string'));assert.equal(manifest.documents,2);
assert.equal(manifest.source,'local-rule-synthesis');
await fs.writeFile(new URL('selected-ma-materials.zip',out),Buffer.from(await delivery.blob.arrayBuffer()));
console.log('PASS 选定材料交付包及独立制作记录；未输出MD/CSV');
