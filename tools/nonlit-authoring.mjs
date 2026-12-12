import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {composeBodyPack,composeBodyBatch} from '../online/nonlit/body-compose.js';
import {newProject} from '../online/nonlit/model.js';
import {defaultFacts,bindings} from '../online/nonlit/body-facts.js';

const sha=s=>createHash('sha256').update(s).digest('hex');
export async function loadAuthoringCorpus(root){
 const catalog=JSON.parse(await fs.readFile(path.join(root,'catalog.json'),'utf8'));
 const data=JSON.parse(await fs.readFile(path.join(root,'authoring/writing-units.json'),'utf8'));
 if(data.schema_version!=='nonlit-writing-units/2'||!Array.isArray(data.units)||data.units.length>20000)throw Error('正文素材库版本无效');
 let annotations={};try{annotations=JSON.parse(await fs.readFile(path.join(root,'annotations.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 const byId=new Map(catalog.items.map(m=>[m.id,{...m,...annotations[m.id]}])),cache=new Map(),ids=new Set(),units=[];
 const p=newProject(),slots=new Set(Object.keys(bindings(p,defaultFacts(p))));
 for(const raw of data.units){
  if(!raw||typeof raw.id!=='string'||ids.has(raw.id)||!/^[a-f0-9]{64}$/.test(raw.source_id)||typeof raw.pattern!=='string'||raw.pattern.length>6000||!raw.pattern.trim()||typeof raw.quote!=='string'||!Number.isInteger(raw.source_start)||raw.source_start<0)throw Error('正文写法单元无效');ids.add(raw.id);
  if(raw.match_any!==undefined&&(!Array.isArray(raw.match_any)||!raw.match_any.length||raw.match_any.length>30||raw.match_any.some(k=>typeof k!=='string'||!k.trim()||k.length>60)))throw Error('业务关键词无效：'+raw.id);
  const m=byId.get(raw.source_id);if(!m)throw Error('原件不存在：'+raw.source_id);
  if(m.disposition!=='included'||m.review_status==='avoid')continue;
  if(m.status?.startsWith('ocr_')&&!m.text_provenance?.reviewed_quotes?.some(q=>q.unit_id===raw.id&&q.quote_sha256===raw.quote_sha256&&q.source_start===raw.source_start))throw Error('扫描件摘录尚未复核：'+raw.id);
  let text=cache.get(m.id);if(text===undefined){const file=path.resolve(root,m.text_file);if(file!==path.resolve(root,'texts',m.id+'.txt'))throw Error('文本层路径无效');text=await fs.readFile(file,'utf8');cache.set(m.id,text);}
  if(text.slice(raw.source_start,raw.source_start+raw.quote.length)!==raw.quote||sha(raw.quote)!==raw.quote_sha256)throw Error('正文原文定位失效：'+raw.id+' / '+m.name+'，须重新提取复核，不能沿用旧素材');
  const slotNames=[...raw.pattern.matchAll(/\{\{([a-z_]+)\}\}/g)].map(m=>m[1]);if(!slotNames.length||slotNames.some(k=>!slots.has(k)))throw Error('素材存在未知或缺失事实槽位：'+raw.id);
  const literal=raw.pattern.replace(/\{\{[a-z_]+\}\}/g,'');
  if(/\d|@|https?:|[A-Z]{2,}-\d|有限公司|股份有限公司/.test(literal))throw Error('未替换的来源数值或主体：'+raw.id);
  for(const key of ['kinds','topics','domains','statuses'])if(!Array.isArray(raw[key])||!raw[key].length||raw[key].some(s=>typeof s!=='string'||s.length>50))throw Error('文种、状态或场景标签无效：'+raw.id);
  units.push({...raw,source_name:m.name,preferred:m.review_status==='preferred'});
 }
 if(!units.length)throw Error('没有可用正文素材；原件可能已停用或正文提取失效');
 return {hash:sha(JSON.stringify(units)),units,forbidden_literals:data.forbidden_literals||[]};
}
export async function composeLocal(root,request){
 const corpus=await loadAuthoringCorpus(root);
 if(request?.schema_version==='nonlit-compose-batch/2')return composeBodyBatch(request,corpus);
 if(request?.schema_version!=='nonlit-compose/2')throw Error('请提交nonlit-compose/2或nonlit-compose-batch/2');
 return {pack:await composeBodyPack(request.project,corpus,{...request.options,facts:request.facts,keys:request.keys})};
}
