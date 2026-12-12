import React,{useEffect,useRef,useState} from 'react';
import {DOMAINS,fieldLabels,newProject,cleanProject,buildPack,batchRequest,fileName} from './model.js';
import {businessBlocks,businessFile,formatsFor,definitions,displayCell} from '../business/model.js';
import {financingWorkbook} from './financing.js';
import {cleanPack,exportPack} from './export.js';
import {documentChars} from './synthesis.js';
import LibraryPanel,{useLibrary} from './LibraryPanel.jsx';
import {composeCase,onlineMode} from './compose-client.js';
import {defaultFacts,cleanFacts} from './body-facts.js';
import {bodyBatchRequest} from './body-compose.js';
import {IndexedDBStore} from '../shared/batch-store.js';
import {BatchRunner} from '../shared/batch.js';
import {assignRevisions,renderMaterial,validateDocument} from '../shared/adapters.js';

const KEY='material-center-nonlit-v1';
function readSaved(){
 try{
  const s=JSON.parse(localStorage.getItem(KEY));if(!s)return null;
  return {project:cleanProject(s.project),pack:s.pack?cleanPack(s.pack):null,previous:s.previous?cleanPack(s.previous):null,selected:Array.isArray(s.selected)?s.selected:[],active:typeof s.active==='string'?s.active:'',settings:s.settings,factDraft:s.factDraft};
 }catch{return {error:'已保存的非诉方案无法完整读取；原存储未改动，可先导入备份或重新生成。'};}
}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}

function BlocksEditor({doc,onChange}){
 const edit=(key,value)=>onChange({...doc,[key]:value});
 return <section className="edit-panel">
  <label>文档名称<input value={doc.title} onChange={e=>edit('title',e.target.value)}/></label>
  <div className="field-grid">{definitions.find(d=>d.id===doc.kind).fields.map(([key,label])=><label key={key}>{label}<input value={doc.fields[key]??''} onChange={e=>edit('fields',{...doc.fields,[key]:e.target.value})}/></label>)}</div>
  {doc.dialogue?.map((q,i)=><fieldset key={i}><legend>问答 {i+1}</legend><input aria-label={'问题'+(i+1)} value={q.question} onChange={e=>edit('dialogue',doc.dialogue.map((x,j)=>j===i?{...x,question:e.target.value}:x))}/><textarea aria-label={'回答'+(i+1)} rows={5} value={q.answer} onChange={e=>edit('dialogue',doc.dialogue.map((x,j)=>j===i?{...x,answer:e.target.value}:x))}/></fieldset>)}
  {doc.messages?.map((m,i)=><fieldset key={i}><legend>邮件 {i+1}</legend>{[['from','发件人'],['to','收件人'],['cc','抄送'],['date','含时区时间'],['subject','主题'],['body','正文']].map(([key,label])=><label key={key}>{label}<textarea rows={key==='body'?5:1} value={m[key]} onChange={e=>edit('messages',doc.messages.map((x,j)=>j===i?{...x,[key]:e.target.value}:x))}/></label>)}<label>附件名（每行一个）<textarea value={m.attachments.join('\n')} onChange={e=>edit('messages',doc.messages.map((x,j)=>j===i?{...x,attachments:e.target.value.split('\n').filter(Boolean)}:x))}/></label></fieldset>)}
  {doc.blocks.map((block,i)=><fieldset key={i}><legend>{block.type==='table'?'明细表':block.type==='heading'?'标题':'段落'} {i+1}</legend>{block.type==='table'?<div className="table-scroll"><table><thead><tr>{block.headers.map((h,c)=><th key={c}>{h}</th>)}</tr></thead><tbody>{block.rows.map((row,r)=><tr key={r}>{row.map((v,c)=><td key={c}><textarea aria-label={`表${i+1}第${r+1}行第${c+1}列`} rows={3} value={v} onChange={e=>edit('blocks',doc.blocks.map((x,j)=>j===i?{...x,rows:x.rows.map((a,b)=>b===r?a.map((y,z)=>z===c?e.target.value:y):a)}:x))}/></td>)}</tr>)}</tbody></table></div>:<textarea rows={block.type==='heading'?1:5} value={block.text} onChange={e=>edit('blocks',doc.blocks.map((x,j)=>j===i?{...x,text:e.target.value}:x))}/>}</fieldset>)}
  {doc.kind==='ledger'&&<div className="table-scroll"><table><thead><tr>{doc.columns.map(c=><th key={c.key}>{c.label}</th>)}</tr></thead><tbody>{doc.rows.map((r,i)=><tr key={i}>{doc.columns.map(c=><td key={c.key}><input aria-label={`台账第${i+1}行${c.label}`} value={displayCell(r[c.key],c)} onChange={e=>{
   const s=e.target.value;let v=s;if(!s)v=null;else if(c.type==='money')v=/^-?\d+(\.\d{0,2})?$/.test(s)?Math.round(Number(s)*100):s;else if(c.type==='number')v=Number(s);else if(c.type==='boolean')v=s==='是';edit('rows',doc.rows.map((x,j)=>j===i?{...x,[c.key]:v}:x));
  }}/></td>)}</tr>)}</tbody></table></div>}
 </section>;
}

export default function App(){
 const [initial]=useState(readSaved),[project,setProject]=useState(()=>initial?.project||newProject()),[pack,setPack]=useState(()=>initial?.pack||null),[previous,setPrevious]=useState(()=>initial?.previous||null),[selected,setSelected]=useState(()=>initial?.selected||[]),[active,setActive]=useState(()=>initial?.active||''),[notice,setNotice]=useState(()=>initial?.error||''),[busy,setBusy]=useState(false),[editing,setEditing]=useState(false),[includeModel,setIncludeModel]=useState(true),[allowSave,setAllowSave]=useState(!initial?.error);const file=useRef(null);
 const library=useLibrary(),[view,setView]=useState('synthesis'),[factText,setFactText]=useState(()=>typeof initial?.factDraft==='string'?initial.factDraft:initial?.pack?.facts?JSON.stringify(initial.pack.facts,null,2):''),[settings,setSettings]=useState(()=>({tone_seed:initial?.settings?.tone_seed??"",useLibrary:initial?.settings?.useLibrary!==false,density:initial?.settings?.density==='standard'?'standard':'raw',edition:Math.min(9999,Math.max(1,Number(initial?.settings?.edition)||1)),chosen:Array.isArray(initial?.settings?.chosen)?initial.settings.chosen.filter(id=>/^[a-f0-9]{64}$/.test(id)):[]}));
 useEffect(()=>{if(!allowSave)return;try{localStorage.setItem(KEY,JSON.stringify({project,pack,previous,selected,active,settings,factDraft:factText}));}catch{setNotice('浏览器保存失败，请导出方案备份。');}},[project,pack,previous,selected,active,settings,factText,allowSave]);
 let factsStale=false;if(pack?.facts&&factText.trim())try{factsStale=JSON.stringify(cleanFacts(JSON.parse(factText),project))!==JSON.stringify(pack.facts);}catch{factsStale=true;}
 const stale=pack&&(Object.keys(pack.project).some(key=>pack.project[key]!==project[key])||factsStale),doc=pack?.documents.find(d=>d.id===active)||pack?.documents[0];
 let blocks=[],error='';if(doc)try{blocks=businessBlocks(doc);}catch(e){error=e.message;}
 const run=fn=>async()=>{if(busy)return;setBusy(true);try{await fn();}catch(e){setNotice(e.message);}finally{setBusy(false);}};
 const updateDoc=value=>setPack(p=>({...p,documents:p.documents.map(d=>d.id===value.id?value:d),...(p.generation?.mode==='library-body/2'?{generation:{...p.generation,documents:p.generation.documents.map(m=>m.document_id===value.id?{...m,edited:true}:m)}}:{})}));
 async function generate(){
  const next=settings.useLibrary?(await composeCase({schema_version:'nonlit-compose/2',project,options:settings,...(factText.trim()?{facts:JSON.parse(factText)}:{})})).pack:buildPack(project);
  setPrevious(pack);setPack(next);setSelected(next.documents.map(d=>d.id));setActive(next.documents[0].id);setEditing(false);setAllowSave(true);setView('synthesis');setSettings(s=>({...s,edition:s.tone_seed!==""?s.edition:Math.min(9999,s.edition+1)}));setNotice(settings.useLibrary?'已生成材料。本次语气种子为 '+next.generation.tone_seed+'。':'已生成基础样本10份，未应用正文素材。');
 }
 async function importFile(e){const f=e.target.files?.[0];e.target.value='';if(!f)return;if(f.size>5*1024*1024)throw Error('方案请控制在5MB内');const p=cleanPack(JSON.parse(await f.text()));setPrevious(pack);setPack(p);setProject(p.project);setFactText(p.facts?JSON.stringify(p.facts,null,2):'');setSelected(p.documents.map(d=>d.id));setActive(p.documents[0].id);setAllowSave(true);setNotice('已导入方案。');}
 async function queue(){const clean=cleanPack(pack),request=clean.generation?.mode==='library-body/2'?bodyBatchRequest(clean,clean.documents.filter(d=>selected.includes(d.id)).map(d=>d.id.slice(d.id.lastIndexOf('-')+1))):batchRequest(clean,selected),store=new IndexedDBStore(),runner=new BatchRunner({store,render:renderMaterial,validate:validateDocument});await assignRevisions(request,await store.get(request.batch_id));await runner.stage(request);window.location.assign(import.meta.env.BASE_URL+'batch/?batch='+encodeURIComponent(request.batch_id));}
 return <>
  <header className="topbar"><a href={import.meta.env.BASE_URL}>素材中心</a><div><h1>非诉材料合成</h1><p>通用文种，按并购、融资与合规补充业务内容。</p></div><div className="actions"><a href={import.meta.env.BASE_URL+'batch/'}>批量制作</a><button onClick={()=>file.current.click()}>导入方案</button><input hidden type="file" accept=".json" ref={file} onChange={e=>importFile(e).catch(e=>setNotice(e.message))}/><button disabled={!pack||busy} onClick={()=>download(new Blob([JSON.stringify(pack,null,2)],{type:'application/json'}),pack.project.project+'_方案.json')}>导出方案</button></div></header>
  {notice&&<div className="notice" role="status">{notice}</div>}
  <div className="nonlit-layout"><aside className="project-panel"><h2>案件信息</h2><label>业务门类<select value={project.domain} onChange={e=>setProject({...newProject(e.target.value),company:project.company,contact:project.contact,reviewer:project.reviewer,date:project.date,cutoff:project.cutoff,amount:project.amount,currency:project.currency})}>{Object.entries(DOMAINS).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
   {Object.entries(fieldLabels).filter(([k])=>!['variant','currency'].includes(k)&&(!['rate','years'].includes(k)||project.domain==='finance')).map(([key,label])=><label key={key}>{label}<input aria-label={label} type={['amount','rate','years'].includes(key)?'number':key==='date'||key==='cutoff'?'date':'text'} step={key==='years'?1:'any'} value={project[key]} onChange={e=>setProject({...project,[key]:['amount','rate','years'].includes(key)?Number(e.target.value):e.target.value})}/></label>)}
   <label>业务场景<select value={project.variant} onChange={e=>setProject({...project,variant:e.target.value})}><option value="manufacturing">生产制造</option><option value="software">软件服务</option></select></label><label>币种<select value={project.currency} onChange={e=>setProject({...project,currency:e.target.value})}><option>CNY</option><option>USD</option></select></label>
   <fieldset className="synthesis-options"><legend>正文合成设置</legend><label className="check"><input type="checkbox" checked={settings.useLibrary} onChange={e=>setSettings(s=>({...s,useLibrary:e.target.checked}))}/>使用素材正文适配</label><label>事项范围<select value={settings.density} onChange={e=>setSettings(s=>({...s,density:e.target.value}))}><option value="raw">完整记录：按全部相关事项</option><option value="standard">主要事项：适当精简</option></select></label>{settings.useLibrary&&<>
    <label>语气种子<input inputMode="numeric" maxLength={10} value={settings.tone_seed} placeholder="留空，每次随机" onChange={e=>setSettings(s=>({...s,tone_seed:e.target.value.trim()}))}/></label>
    <p className="hint">固定种子时保留当前轮次。换一个数字，可在同一轮比较措辞。留空恢复随机轮换。</p>
    {pack?.generation?.tone_seed!=null&&<div className="actions">
     <button type="button" disabled={busy} onClick={()=>setSettings(s=>({...s,tone_seed:String(pack.generation.tone_seed),edition:pack.generation.edition}))}>沿用本次种子和轮次</button>
     <button type="button" disabled={busy} onClick={()=>setSettings(s=>({...s,tone_seed:''}))}>恢复随机</button>
    </div>}
   </>}<p className="hint">{library.stats?.writing?onlineMode?`已载入 ${library.stats.writing.units} 条脱敏写法。案件内容在浏览器内处理，草稿保存在此浏览器。`:`正文素材：${library.stats.writing.sources}份原件、${library.stats.writing.units}个已核对写法。`:(library.error||'正在读取写法库…')}<br/>下一轮批次 {settings.edition}。篇幅取决于事实事项，不按固定字数或行数补齐。</p>{library.stats?.writing?.error&&<p className="warning">{library.stats.writing.error}</p>}</fieldset>
   <details className="facts-editor"><summary>案件事实底稿</summary><p className="hint">实际案件可在这里粘贴事实JSON。每项可补materials（文件版本、收件范围与原文摘录）和history（原经办动作），用于生成对应原始记录。未填写时使用明确标记的合成示例事实；多case批量清单需逐案提供事实底稿。</p><button disabled={busy} onClick={run(()=>setFactText(JSON.stringify(defaultFacts(project),null,2)))}>载入本项目示例事实</button><label>事实JSON<textarea aria-label="案件事实JSON" rows={16} spellCheck={false} value={factText} onChange={e=>setFactText(e.target.value)}/></label><button onClick={()=>setFactText('')}>清空事实草稿</button>{pack?.facts&&<button onClick={()=>download(new Blob([JSON.stringify(pack.facts,null,2)],{type:'application/json'}),pack.project.project+'_事实底稿.json')}>下载本次冻结事实</button>}</details>
   <button className="primary wide" disabled={busy||(settings.useLibrary&&!library.stats?.writing?.units)} onClick={run(generate)}>生成一组材料</button><p className="hint">重新生成会替换当前材料，可恢复上次合成。主体、金额、时间与状态使用同一份事实底稿。</p>
   {previous&&<button disabled={busy} onClick={()=>{setPack(previous);setProject(previous.project);setFactText(previous.facts?JSON.stringify(previous.facts,null,2):'');setSelected(previous.documents.map(d=>d.id));setActive(previous.documents[0].id);setPrevious(pack);setNotice('已恢复上一次合成。');}}>恢复上次合成</button>}
  </aside><main className="materials-panel"><div className="view-tabs"><button aria-pressed={view==='synthesis'} onClick={()=>setView('synthesis')}>材料合成</button><button aria-pressed={view==='library'} onClick={()=>setView('library')}>{onlineMode?'脱敏写法库':'本地素材库'}</button></div>{view==='library'?<LibraryPanel library={library} domain={project.domain} chosen={settings.chosen} onChoose={chosen=>setSettings(s=>({...s,chosen}))}/>:<>
   {!pack?<section className="empty"><h2>先填写案件信息，再合成材料</h2><p>每组包含资料请求、答复、访谈、邮件、目录，以及本门类的三份业务文书和两份明细台账。</p><p>保留口语、正常业务、缺失附件、不同版本和待核状态。独立合成的文件带有合成材料标记。</p>{onlineMode&&<p>合成在浏览器内完成。请在“脱敏写法库”查看可用写法，或在“批量制作”中载入三案示例。</p>}</section>:<>
    <div className="pack-heading"><div><h2>{pack.project.project}</h2><p>{DOMAINS[pack.project.domain]} · {pack.documents.length}份材料 · 资料截至{pack.project.cutoff}</p></div><button disabled={busy} onClick={()=>setSelected(pack.documents.map(d=>d.id))}>全选</button></div>
    {stale&&<p className="warning" role="alert">案件信息已修改，下方仍是上次合成版本。请重新生成后导出。</p>}
    <div className="delivery-bar"><button className="primary" disabled={busy||stale||!selected.length||!!error} onClick={run(async()=>{setNotice('正在逐份生成文件，请稍候。');const result=await exportPack(pack,selected,{includeModel,onProgress:(_,title)=>setNotice('正在制作：'+title)});download(result.blob,pack.project.project+'_非诉材料.zip');setNotice('已生成'+result.artifacts.length+'个文件并发起下载。');})}>下载所选材料包</button><button disabled={busy||stale||!selected.length||!!error} onClick={run(queue)}>送入批量制作</button>{pack.project.domain==='finance'&&<><label className="check"><input type="checkbox" checked={includeModel} onChange={e=>setIncludeModel(e.target.checked)}/>材料包附融资测算</label><button disabled={busy||stale} onClick={run(async()=>download(await financingWorkbook(pack.project),pack.project.project+'融资测算.xlsx'))}>单独下载融资测算</button></>}</div>
    <p className="hint">文书导出Word与可检索PDF，台账导出Excel。融资测算随材料包或单独下载，批量制作处理所选文书与台账。引用但未随包提供的原件仍需补充。</p>
    <div className="document-layout"><nav className="document-list" aria-label="材料列表">{pack.documents.map(d=><div key={d.id} className={d.id===doc?.id?'document-item selected':'document-item'}><input aria-label={'选择'+d.title} type="checkbox" checked={selected.includes(d.id)} onChange={e=>setSelected(s=>e.target.checked?[...s,d.id]:s.filter(id=>id!==d.id))}/><button onClick={()=>{setActive(d.id);setEditing(false);}}>{d.title}<small>{d.kind==='ledger'?d.rows.length+'行明细':'Word / PDF'}</small></button></div>)}</nav>
     <section className="document-main">{doc&&<><div className="document-tools"><button onClick={()=>setEditing(v=>!v)}>{editing?'查看预览':'编辑内容'}</button>{formatsFor(doc).filter(f=>f!=='csv').map(format=><button key={format} disabled={busy||stale||!!error} onClick={run(async()=>download(await businessFile(doc,format),fileName(doc)+'.'+format))}>下载 {format.toUpperCase()}</button>)}</div>
      {pack.generation&&!error&&<div className="source-usage"><p>{pack.generation.mode==='library-body/2'?'素材正文适配':'旧结构扩充方案'} · 第{pack.generation.edition}轮{pack.generation.tone_seed!=null&&<> · 语气种子 {pack.generation.tone_seed}</>} · 当前正文 {documentChars(doc).toLocaleString()} 字符</p>{(()=>{const m=pack.generation.documents.find(m=>m.document_id===doc.id);if(!m)return null;return pack.generation.mode==='library-body/2'?<p className="hint">采用 {m.fragments.length} 条写法，事项取自本次合成底稿。<br/>{[...new Set(m.fragments.map(f=>f.name))].join('；')}</p>:<p className="hint">此方案为旧结构扩充版，重新生成将应用正文适配。</p>;})()}</div>}
      {error&&<p className="warning" role="alert">{error}</p>}
      {editing?<BlocksEditor doc={doc} onChange={updateDoc}/>:<article className="document-paper"><p className="synthetic">合成案例材料</p><h2>{doc.title}</h2>{blocks.map((b,i)=>b.type==='table'?<div className="table-scroll" key={i}><table><thead><tr>{b.headers.map((h,j)=><th key={j}>{h}</th>)}</tr></thead><tbody>{b.rows.map((row,r)=><tr key={r}>{row.map((v,c)=><td key={c}>{v}</td>)}</tr>)}</tbody></table></div>:b.type==='heading'?<h3 key={i}>{b.text}</h3>:<p key={i}>{b.text}</p>)}</article>}
     </>}</section></div>
   </>}
  </>}</main></div>
 </>;
}
