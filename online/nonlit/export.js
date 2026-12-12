import {cleanProject,fileName} from './model.js';
import {cleanBusiness,businessFile} from '../business/model.js';
import {financingWorkbook} from './financing.js';
import {cleanGeneration} from './synthesis.js';
import {cleanBodyGeneration} from './body-compose.js';
import {cleanFacts,factsDigest} from './body-facts.js';
import {digest} from '../shared/batch.js';

export function cleanPack(input){
 if(!input||!Array.isArray(input.documents)||!input.documents.length||input.documents.length>100)throw Error('方案需含1至100份材料');
 const project=cleanProject(input.project),documents=input.documents.map(cleanBusiness);
 if(new Set(documents.map(d=>d.id)).size!==documents.length)throw Error('方案文档编号重复');
 if(documents.some(d=>!d.id.startsWith(project.id+'-')))throw Error('材料编号与项目不一致');
 const pack={project,documents};
 if(input.generation){pack.generation=input.generation.mode==='library-body/2'?cleanBodyGeneration(input.generation):cleanGeneration(input.generation);if(pack.generation.documents.some(d=>!documents.some(x=>x.id===d.document_id)))throw Error('合成记录引用了不存在的文档');}
 if(input.facts)pack.facts=cleanFacts(input.facts,project);
 if(pack.generation?.mode==='library-body/2'&&!pack.facts)throw Error('正文合成方案缺少冻结事实底稿');
 if(pack.generation?.mode==='library-body/2'&&(pack.generation.documents.length!==documents.length||new Set(pack.generation.documents.map(d=>d.document_id)).size!==documents.length))throw Error('每份正文需有唯一的来源记录');
 return pack;
}
export async function exportPack(input,selected,options={}){
 const pack=cleanPack(input),ids=selected??pack.documents.map(d=>d.id);
 if(pack.generation?.mode==='library-body/2'&&await factsDigest(pack.project,pack.facts)!==pack.generation.facts_hash)throw Error('事实底稿已变更，请重新合成后导出');
 if(pack.generation?.mode==='library-body/2')for(const d of pack.documents){const m=pack.generation.documents.find(m=>m.document_id===d.id);if(!m.edited&&await digest(d)!==m.document_hash)throw Error('正文已改动但未标记人工编辑，请重新合成后导出');}
 if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!pack.documents.some(d=>d.id===id)))throw Error('所选材料编号无效或重复');
 const documents=pack.documents.filter(d=>ids.includes(d.id));if(!documents.length)throw Error('请至少选择一份材料');
 const {default:JSZip}=await import('jszip'),zip=new JSZip(),artifacts=[];const used=new Set();
 for(const d of documents){
  for(const format of d.kind==='ledger'?['xlsx']:['docx','pdf']){
   let name=fileName(d)+'.'+format;if(used.has(name))throw Error('文件名重复，请修改文档名称：'+name);used.add(name);
   const blob=await businessFile(d,format,options),bytes=new Uint8Array(await blob.arrayBuffer());
   zip.file('Reference/'+name,bytes);artifacts.push({document_id:d.id,title:d.title,format,path:'Reference/'+name,bytes:bytes.length});
  }
  options.onProgress?.(artifacts.length,d.title);
 }
 if(options.includeModel&&pack.project.domain==='finance'){
  const blob=await financingWorkbook(pack.project),name=pack.project.project+'融资测算.xlsx';
  zip.file('Reference/'+name,new Uint8Array(await blob.arrayBuffer()));artifacts.push({document_id:pack.project.id+'-financing-model',format:'xlsx',path:'Reference/'+name,bytes:blob.size});
 }
 const publicWriting=pack.generation?.mode==='library-body/2'&&pack.generation.documents.every(d=>d.fragments.every(f=>f.name.startsWith('公开写法 ')));
 zip.file('制作记录/文件清单.json',JSON.stringify({schema_version:'nonlit-delivery/1',source:publicWriting?'browser-public-writing':'local-rule-synthesis',project_id:pack.project.id,domain:pack.project.domain,documents:documents.length+(options.includeModel&&pack.project.domain==='finance'?1:0),artifacts,scope:'合成材料供逐份复核，不是法律结论或工作台线上回收凭证。'},null,2));
 if(pack.generation)zip.file('制作记录/样本与合成记录.json',JSON.stringify({...pack.generation,documents:pack.generation.documents.filter(d=>ids.includes(d.document_id)),scope:publicWriting?'来源编号和校验值对应脱敏写法。案件内容取自冻结底稿，原始参考文件未随包提供。':pack.generation.mode==='library-body/2'?'正文按已核对原文位置的写法单元适配冻结事实；来源引文与当前案件事实分开保存。':'原件仅作为结构、篇幅及样本轮换参考；合成事实来自当前项目与本地规则。'},null,2));
 if(pack.facts)zip.file('制作记录/冻结事实底稿.json',JSON.stringify(pack.facts,null,2));
 return {blob:await zip.generateAsync({type:'blob',compression:'DEFLATE'}),artifacts};
}
