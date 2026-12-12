import {tonePattern,toneSeed} from './tone.js';
import {buildPack,batchRequest,cleanProject} from './model.js';
import {cleanBusiness,businessBlocks} from '../business/model.js';
import {defaultFacts,cleanFacts,bindings,factsDigest,states} from './body-facts.js';
import {digest} from '../shared/batch.js';
import {supportingBlocks,attachLedgerRecords} from './body-records.js';

const para=text=>({type:'paragraph',text}),heading=text=>({type:'heading',text});
const hash=s=>{let n=2166136261;for(const c of s)n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0;};
const chars=d=>businessBlocks(d).map(b=>b.type==='table'?b.rows.flat().join(''):b.text).join('').replace(/\s/g,'').length;
const docKey=d=>d.id.slice(d.id.lastIndexOf('-')+1);
const pendingOnly=/尚未|未取得|未形成|还没有|待补|仍挂|暂保留|不.*全部解除/;

export function cleanBodyGeneration(g){
 if(!g||g.mode!=='library-body/2'||!Number.isInteger(g.edition)||g.edition<1||g.edition>9999||!Array.isArray(g.documents)||g.documents.length>100||!/^[a-f0-9]{64}$/.test(g.facts_hash)||!/^[a-f0-9]{64}$/.test(g.corpus_hash))throw Error('正文合成记录无效');
 const documents=g.documents.map(d=>{
  if(typeof d.document_id!=='string'||d.document_id.length>100||!Array.isArray(d.fragments)||d.fragments.length>300)throw Error('正文出处记录无效');
  const fragments=d.fragments.map(f=>{
   if(typeof f.unit_id!=='string'||f.unit_id.length>60||!/^[a-f0-9]{64}$/.test(f.source_id)||!/^[a-f0-9]{64}$/.test(f.quote_sha256)||typeof f.name!=='string'||f.name.length>400||!Number.isInteger(f.source_start)||f.source_start<0||typeof f.record_id!=='string'||f.record_id.length>40)throw Error('正文素材定位无效');
   return {unit_id:f.unit_id,source_id:f.source_id,name:f.name,source_start:f.source_start,quote_sha256:f.quote_sha256,record_id:f.record_id,role:String(f.role||'').slice(0,40)};
  });
  const after_chars=Number(d.after_chars);if(!Number.isInteger(after_chars)||after_chars<0||after_chars>1e6)throw Error('正文篇幅记录无效');
  if(!/^[a-f0-9]{64}$/.test(d.document_hash))throw Error('正文冻结校验值无效');
  return {document_id:d.document_id,after_chars,document_hash:d.document_hash,edited:d.edited===true,fragments};
 });
 if(g.tone_seed!==undefined&&!Number.isInteger(g.tone_seed))throw Error('语气种子无效');
 return {mode:g.mode,...(g.tone_seed===undefined?{}:{tone_seed:toneSeed(g.tone_seed)}),density:g.density==='standard'?'standard':'raw',edition:g.edition,facts_hash:g.facts_hash,corpus_hash:g.corpus_hash,documents,quality:g.quality&&typeof g.quality==='object'?{errors:Array.isArray(g.quality.errors)?g.quality.errors.slice(0,100).map(String):[],warnings:Array.isArray(g.quality.warnings)?g.quality.warnings.slice(0,100).map(String):[]}: {errors:[],warnings:[]}};
}

function render(pattern,values){
 return pattern.replace(/\{\{([a-z_]+)\}\}/g,(_,key)=>{if(!(key in values))throw Error('素材包含未知事实槽位：'+key);return values[key];}).replace(/([。！？]”)。/g,'$1');
}
function sourceEligible(u,kind,p,r,values){
 // Narrow subject-specific units even when two records share the same topic.
 if(u.match_any&&!u.match_any.some(k=>[r.title,r.detail,...(r.materials||[]).filter(m=>!['withdrawn','missing'].includes(m.status)).map(m=>m.name)].some(t=>t.includes(k))))return false;
 if([...u.pattern.matchAll(/\{\{([a-z_]+)\}\}/g)].some(([,key])=>values[key]===''))return false;
 if(!u.kinds.includes(kind)||!u.domains.some(d=>d==='*'||d===p.domain)||!u.topics.some(t=>t==='*'||t===r.topic))return false;
 if(u.statuses&&!u.statuses.some(s=>s==='*'||s===r.status))return false;
 if(u.pattern.includes('{{amount}}')&&r.amount===null)return false;
 if(['completed','confirmed','approved'].includes(r.status)&&pendingOnly.test(u.pattern))return false;
 return true;
}
export async function composeBodyPack(input,corpus,options={}){
 const p=cleanProject(input),facts=options.facts?cleanFacts(options.facts,p):defaultFacts(p),edition=options.edition||1;
 if(!Number.isInteger(edition)||edition<1||edition>9999||!corpus?.units?.length||!/^[a-f0-9]{64}$/.test(corpus.hash))throw Error('正文素材或轮换批次无效');
 const seed=toneSeed(options.tone_seed);
 const plan=buildPack(p),used=new Map(),usedInDocument=new Map(),usedText=new Set(),meta=[],records=facts.records;
 const requested=options.keys||plan.documents.map(docKey);
 if(!Array.isArray(requested)||!requested.length||requested.some(k=>!plan.documents.some(d=>docKey(d)===k))||new Set(requested).size!==requested.length)throw Error('所选非诉文种无效或重复');
 const choose=(kind,r,docId,trace,role='body')=>{
  const values=bindings(p,facts,r);
  let candidates=corpus.units.filter(u=>sourceEligible(u,kind,p,r,values));
  if(!candidates.length)throw Error('正文素材不足：'+kind+' / '+r.topic+'；请补充该文种素材或调整事实事项');
  candidates=candidates.sort((a,b)=>(used.get(a.id)||0)-(used.get(b.id)||0)||Number(b.preferred)-Number(a.preferred)||a.id.localeCompare(b.id));
  const localUsed=usedInDocument.get(docId)||new Map();
  const preferred=new Set(options.chosen||[]),score=u=>(localUsed.get(u.id)||0)*1000+(used.get(u.id)||0)*3-(preferred.has(u.source_id)?30:u.preferred?1:0)-(u.topics.includes(r.topic)?8:0)-(u.domains.includes(p.domain)?3:0)-(u.match_any?18:0);
  const ordered=[...candidates].sort((a,b)=>score(a)-score(b)||hash(p.id+docId+r.id+edition+a.id+role)-hash(p.id+docId+r.id+edition+b.id+role));
  const phrase=u=>render(tonePattern(u.pattern,kind,seed,p.id,u.voice,r.id),values);
  const unit=ordered.find(u=>role==='basis'||!usedText.has(phrase(u)));if(!unit)throw Error('正文素材已不足以避免整段重复：'+docId+' / '+r.id);
  const text=phrase(unit);
  usedText.add(text);used.set(unit.id,(used.get(unit.id)||0)+1);localUsed.set(unit.id,(localUsed.get(unit.id)||0)+1);usedInDocument.set(docId,localUsed);
  trace.push({unit_id:unit.id,source_id:unit.source_id,name:unit.source_name,source_start:unit.source_start,quote_sha256:unit.quote_sha256,record_id:r.id,role});return {text,unit};
 };
 function recordTopics(key){return ({
  disclosure:['scope','rights','consent','personnel','version','payment'],closing:['authorization','consent','security','rights','personnel'],handover:['scope','rights','personnel','ordinary'],
  terms:['budget','debt','cashflow','payment','version'],security:['security','scope','rights','account','debt'],drawdown:['authorization','account','security','budget','debt'],
  policy:['access','log','vendor','training','ordinary'],incident:['access','log','payment','vendor','version'],remediation:['access','log','vendor','training','authorization'],
  assets:['scope','rights','ordinary'],customers:['consent','payment'],debts:['budget','debt','cashflow','payment'],collateral:['security','scope','account'],thirdparties:['vendor','payment','ordinary'],controls:['access','log','training','authorization']
 })[key];}
 const documents=[];
 for(const original of plan.documents){
  const key=docKey(original);if(!requested.includes(key))continue;
  const d=structuredClone(original),trace=[];d.blocks=[];
  const focus=recordTopics(key),rs=focus?records.filter(r=>focus.includes(r.topic)):records;
  if(!rs.length)throw Error('事实底稿中没有'+key+'所需事项，请取消该文种或补充事实');
  if(key==='interview'){
   d.fields.role=p.company+'项目业务负责人';d.fields.place='待补录';d.fields.confirmation='待确认';d.dialogue=[];
   for(const r of rs){const {text}=choose('interview',r,d.id,trace),breakAt=text.indexOf('\n');
    d.dialogue.push({question:breakAt<0?r.question:text.slice(0,breakAt),answer:breakAt<0?text:text.slice(breakAt+1)});
   }
  }else if(key==='email'){
   d.messages=rs.map((r,i)=>{
    const {text,unit}=choose('email',r,d.id,trace),role=unit.voice==='legal'?p.reviewer:unit.voice==='finance'?'财务经办':unit.voice==='records'?'项目资料员':p.contact;
    // A reply cannot predate the material or action it is describing.
    const sent=[r.date,...(r.history||[]).map(h=>h.date),...(r.materials||[]).filter(m=>m.status!=='missing').map(m=>m.date).filter(Boolean)].sort().at(-1);
    const ownerAddress=r.owner+' <team.'+hash(p.id+r.owner).toString(36)+'@example.invalid>';
    const minutes=hash(p.id+r.id+sent)%540;
    const time=[9+Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':');
    const recipient=role===p.reviewer?p.contact:p.reviewer;
    const direct=unit.pattern.includes('{{owner}}')&&text.startsWith(r.owner);
    return {from:role+' <'+(unit.voice||'project')+'@example.invalid>',
     to:direct?ownerAddress:recipient+' <'+(recipient===p.contact?'business':'legal')+'@example.invalid>',
     cc:direct?'':i%3===0?ownerAddress:'',date:sent+'T'+time+':00+08:00',
     subject:r.id+' / '+r.title,body:text,attachments:[],deliveryRecord:''};
   });d.messages.sort((a,b)=>a.date.localeCompare(b.date));
  }else if(d.kind==='ledger'&&key!=='index'){
   d.fields.basis=choose('ledger',rs[0],d.id,trace,'basis').text;
   d.columns=[{key:'id',label:'事项编号',type:'text',width:17},{key:'date',label:'原记录日期',type:'date',width:15},{key:'title',label:'事项',type:'text',width:30},{key:'owner',label:'责任部门',type:'text',width:17},{key:'amount',label:'登记金额（'+p.currency+'）',type:'money',width:22},{key:'status',label:'原状态',type:'text',width:16},{key:'detail',label:'原事项与未决内容',type:'text',width:65}];
   d.rows=rs.map(r=>({id:r.id,date:r.date,title:r.title,owner:r.owner,amount:r.amount,status:states[r.status],detail:r.detail}));
  }else if(key==='index'){
   d.fields.basis=choose('index',rs[0],d.id,trace,'basis').text;
  }else{
   // Each paragraph is a source-derived unit, adapted to a specific frozen matter.
   if(key==='policy'){
    d.title=p.project+'第三方作业与记录管理制度工作稿';
    d.fields.scope='适用事项为'+rs.map(r=>r.title).join('、');
   }
   if(key==='terms')d.blocks.push(para(choose('terms-intro',rs[0],d.id,trace,'lead').text));
   const selected=options.density==='standard'?rs.slice(0,Math.max(3,Math.ceil(rs.length*.7))):rs;
   for(const r of selected){
    const {text}=choose(key,r,d.id,trace);d.blocks.push(heading(r.id+' '+r.title),para(text));
   }
  }
  if(d.kind==='ledger'&&key!=='index')attachLedgerRecords(d,rs);
  else if(key!=='index'&&key!=='email'){
   const referenced=new Set(trace.filter(t=>t.role==='body').map(t=>t.record_id));
   d.blocks.push(...supportingBlocks(key,rs.filter(r=>referenced.has(r.id))));
  }
  const cleaned=cleanBusiness(d);documents.push(cleaned);meta.push({document_id:d.id,after_chars:chars(cleaned),document_hash:await digest(cleaned),fragments:trace});
 }
 const index=documents.find(d=>docKey(d)==='index');
 if(index){index.columns=[{key:'name',label:'本轮文件',type:'text',width:60},{key:'format',label:'格式',type:'text',width:15},{key:'status',label:'提供范围',type:'text',width:30}];index.rows=documents.map(d=>({name:d.title,format:d.kind==='ledger'?'Excel':'Word / PDF',status:d.id===index.id?'本目录':'本轮生成，正文所述待补原件不计作已随附'}));Object.assign(meta.find(m=>m.document_id===index.id),{after_chars:chars(index),document_hash:await digest(index)});}
 const quality=checkBodyPack({project:p,documents,facts},corpus);
 if(quality.errors.length)throw Error('正文检查未通过：'+quality.errors.join('；'));
 const generation=cleanBodyGeneration({mode:'library-body/2',tone_seed:seed,density:options.density,edition,facts_hash:await factsDigest(p,facts),corpus_hash:corpus.hash,documents:meta,quality});
 return {project:p,documents,facts,generation};
}

export function checkBodyPack(pack,corpus){
 const errors=[],warnings=[],seen=new Set(),all=pack.documents.map(d=>JSON.stringify(d)).join('\n');
 if(/\{\{[a-z_]+\}\}|undefined|\bNaN\b/.test(all))errors.push('正文存在未填槽位或无效值');
 for(const d of pack.documents){
  const parts=d.kind==='interview'?d.dialogue.map(q=>q.answer):d.kind==='email'?d.messages.map(m=>m.body):d.blocks.filter(b=>b.type==='paragraph').map(b=>b.text);
  for(const s of parts){if(s.length>50&&seen.has(s))errors.push('重复正文段落：'+d.title);seen.add(s);}
  if(d.kind==='ledger'&&d.rows.length>pack.facts.records.length&&docKey(d)!=='index')errors.push('明细行数超过事实事项，疑似补齐循环行');
 }
 if(corpus?.forbidden_literals)for(const literal of corpus.forbidden_literals){if(literal.length>=4&&all.includes(literal)&&!JSON.stringify({project:pack.project,facts:pack.facts}).includes(literal))errors.push('混入来源案件事实：'+literal);}
 const sourceCount=new Set(corpus?.units?.map(u=>u.source_id)||[]).size;if(sourceCount<4)warnings.push('当前可用原件来源较少，建议补充文种样本');
 return {errors:[...new Set(errors)],warnings};
}

export function bodyBatchRequest(pack,keys){
 const ids=keys?pack.documents.filter(d=>keys.includes(docKey(d))).map(d=>d.id):pack.documents.map(d=>d.id),batch=batchRequest(pack,ids);
 for(const d of batch.documents)d.payload.authoring={schema_version:'nonlit-body-authoring/2',project:pack.project,project_id:pack.project.id,edition:pack.generation.edition,...(pack.generation.tone_seed===undefined?{}:{tone_seed:pack.generation.tone_seed}),facts_hash:pack.generation.facts_hash,corpus_hash:pack.generation.corpus_hash,facts:pack.facts,document:pack.generation.documents.find(m=>m.document_id===d.document_id)};
 return batch;
}
export async function composeBodyBatch(request,corpus){
 if(!request||request.schema_version!=='nonlit-compose-batch/2'||!Array.isArray(request.cases)||request.cases.length<1||request.cases.length>30||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(request.batch_id)||typeof request.name!=='string'||!request.name.trim()||request.name.length>150)throw Error('非诉案件合成清单无效；每批1至30个case');
 const batchSeed=toneSeed(request.tone_seed);
 const ids=new Set(),factSignatures=new Set(),packs=[],documents=[];
 for(const entry of request.cases){const project=cleanProject(entry.project);if(ids.has(project.id))throw Error('case编号重复，不能覆盖同一case');ids.add(project.id);
  if(request.cases.length>1&&!entry.facts)throw Error('多case批量合成需逐案提供事实底稿，不能仅替换名称复制示例案件');
  const pack=await composeBodyPack(project,corpus,{tone_seed:batchSeed,...entry.options,facts:entry.facts,keys:entry.keys});
  const signature=JSON.stringify(pack.facts.records.map(r=>[r.topic,r.title,r.status,r.detail,(r.materials||[]).map(m=>[m.name,m.version,m.status,m.excerpt]),(r.history||[]).map(h=>[h.actor,h.action,h.detail])]));if(factSignatures.has(signature))throw Error('多case事实事项完全相同，仅换名称或数字不能视为不同案件；请补充业务事实');factSignatures.add(signature);
  packs.push(pack);documents.push(...bodyBatchRequest(pack).documents);
 }
 // Compare normalized prose, not filenames, IDs, money or dates.
 const signatures=new Map(),warnings=[],earlier=[];
 for(const pack of packs)for(const d of pack.documents){
  if(d.kind==='ledger')continue;
  const text=(d.kind==='interview'?d.dialogue.map(q=>q.answer):d.kind==='email'?d.messages.map(m=>m.body):d.blocks.filter(b=>b.type==='paragraph').map(b=>b.text)).join('\n');
  let normalized=text;for(const value of [pack.project.company,pack.project.counterparty,pack.project.project,pack.project.contact,pack.project.reviewer])normalized=normalized.split(value).join('ENTITY');normalized=normalized.replace(/\d[\d,.:%-]*/g,'N');
  if(normalized.length>150&&signatures.has(normalized))throw Error('跨case正文仅替换名称或数字：'+d.title+'；请补充不同事实或正文素材');signatures.set(normalized,d.id);
  const compact=normalized.replace(/\s/g,''),grams=new Set();for(let i=0;i<compact.length-6;i+=2)grams.add(compact.slice(i,i+7));
  for(const previous of earlier){if(previous.key!==docKey(d)||previous.project===pack.project.id||grams.size<40||previous.grams.size<40)continue;let common=0;for(const g of grams)if(previous.grams.has(g))common++;const similarity=common/(grams.size+previous.grams.size-common);
   if(similarity>.88)throw Error('跨case正文高度重复：'+previous.title+' / '+d.title+'；请补充有差异的业务事实或写法素材');if(similarity>.68)warnings.push('相近正文需抽查：'+previous.title+' / '+d.title);
  }
  earlier.push({key:docKey(d),project:pack.project.id,title:d.title,grams});
 }
 if(documents.length>500)throw Error('本批文书超过500份，请拆分');
 return {packs,batch:{schema_version:'material-batch/1',batch_id:request.batch_id,name:request.name,documents},quality:{errors:[],warnings}};
}
