import React,{useEffect,useState} from 'react';
import {DOMAINS} from './model.js';

import {onlineMode,localRequest as libraryRequest} from './compose-client.js';
import PublicPanel from './PublicPanel.jsx';
const extractionLabel={ok:'文本层可读',partial:'文本层部分提取',needs_ocr:'扫描件待OCR',image_only:'图像原件待OCR',ocr_partial:'已OCR指定页，待逐段核对',ocr_reviewed_partial:'已OCR指定页并核对选段',unsupported:'保留原件，暂不支持提取',error:'提取失败'};
export function useLibrary(){
 const [stats,setStats]=useState(null),[profiles,setProfiles]=useState([]),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;
 const load=onlineMode?import('./browser-library.js').then(m=>m.publicLibrary()).then(({units})=>[{writing:{units:units.length}},units]):Promise.all([libraryRequest('stats'),libraryRequest('profiles')]);
 load.then(([s,p])=>{if(active){setStats(s);setProfiles(p.profiles);setError('');}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[revision]);
 return {stats,profiles,error,reload:()=>setRevision(r=>r+1)};
}

export default function LibraryPanel(props){
 return onlineMode?<PublicPanel {...props}/>:<LocalPanel {...props}/>;
}
function LocalPanel({library,domain,chosen,onChoose}){
 const [q,setQ]=useState(''),[family,setFamily]=useState(''),[filterDomain,setDomain]=useState(domain),[disposition,setDisposition]=useState('included'),[offset,setOffset]=useState(0),[result,setResult]=useState({items:[],total:0}),[detail,setDetail]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 const [editFamily,setEditFamily]=useState(''),[editDomains,setEditDomains]=useState([]),[note,setNote]=useState('');
 useEffect(()=>{setDomain(domain);setOffset(0);},[domain]);
 useEffect(()=>{let active=true;setBusy(true);const timer=setTimeout(()=>{
  const params=new URLSearchParams({q,family,domain:filterDomain,disposition,offset:String(offset),limit:'20'});
  libraryRequest('materials?'+params).then(data=>{if(active){setResult(data);setError('');}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setBusy(false);});
 },200);return()=>{active=false;clearTimeout(timer);};},[q,family,filterDomain,disposition,offset,revision]);
 async function open(id){try{setError('');const d=await libraryRequest('material/'+id);setDetail(d);setEditFamily(d.family);setEditDomains(d.domains);setNote(d.note||'');}catch(e){setError(e.message);}}
 async function review(review_status){
  try{const updated=await libraryRequest('review/'+detail.id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({family:editFamily,domains:editDomains,note,review_status})});setDetail({...detail,...updated});setRevision(v=>v+1);library.reload();setError('');}catch(e){setError(e.message);}
 }
 const selectedProfiles=new Set(library.stats?.writing?.source_ids||[]);
 return <details className="library-panel" open>
  <summary>本地非诉素材库{library.stats&&` · ${library.stats.stats.included.toLocaleString()} 个业务原件`}</summary>
  {library.error?<p role="alert" className="warning">{library.error}<button onClick={library.reload}>重新连接</button></p>:<>
   {library.stats&&<p className="library-stats">{library.stats.stats.source_cases} 个案例来源，{library.stats.stats.unique_originals.toLocaleString()} 个独立原件；合并 {library.stats.stats.exact_duplicates_merged} 处相同文件来源。{library.stats.stats.excluded} 件法规／法律分析另存；{library.stats.stats.classification_pending} 件待进一步归类。</p>}
   <p className="hint">原件保留本地，不随网站发布。已核对的正文写法会适配当前案件事实，保留原文定位；尚未提取正文写法的原件可检索、复核标签，暂不冒充可合成正文素材。</p>
   <div className="library-filters"><label>检索原件<input type="search" value={q} placeholder="文件名、项目或正文关键词" onChange={e=>{setQ(e.target.value);setOffset(0);}}/></label>
    <label>业务门类<select value={filterDomain} onChange={e=>{setDomain(e.target.value);setOffset(0);}}><option value="">全部门类</option>{Object.entries(DOMAINS).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
    <label>通用品类<select value={family} onChange={e=>{setFamily(e.target.value);setOffset(0);}}><option value="">全部通用品类</option>{Object.entries(library.stats?.families||{}).map(([v,n])=><option key={v} value={v}>{v} {n}</option>)}</select></label>
    <label>收录范围<select value={disposition} onChange={e=>{setDisposition(e.target.value);setOffset(0);}}><option value="included">业务材料</option><option value="excluded">法规／法律分析（隔离）</option><option value="all">全部原件</option></select></label>
   </div>
   <div className="delivery-bar"><span>{busy?'正在检索…':`共 ${result.total} 件`}</span><span>已选 {chosen.length} 个正文来源</span>{chosen.length>0&&<button onClick={()=>onChoose([])}>恢复自动选样</button>}</div>
   {error&&<p role="alert" className="warning">{error}</p>}
   <div className="library-grid"><div className="library-results" aria-label="素材检索结果">{result.items.map(m=><div key={m.id} className={'library-card'+(detail?.id===m.id?' active':'')}>
    <button className="library-title" onClick={()=>open(m.id)}>{m.name}</button><p>{m.classification_basis==='unclassified-fallback'?'待归类':m.family+' '+m.family_label} · {m.extension.slice(1).toUpperCase()} · {m.chars.toLocaleString()} 字符</p>
    <p>{m.sources[0].case_name} · {m.sources.length} 处来源{m.template_group_size>1?` · 相似模板组 ${m.template_group_size} 件`:''}{m.review_status==='preferred'?' · 优先样本':m.review_status==='avoid'?' · 已停用选样':''}</p>
    <div className="delivery-bar"><button onClick={()=>open(m.id)}>查看正文与标签</button><a href={m.original_url} download>下载原件</a>{selectedProfiles.has(m.id)&&<button aria-pressed={chosen.includes(m.id)} onClick={()=>onChoose(chosen.includes(m.id)?chosen.filter(id=>id!==m.id):[...chosen,m.id])}>{chosen.includes(m.id)?'已选为正文来源':'优先使用此正文来源'}</button>}</div>
   </div>)}</div>
   {detail&&<section className="library-detail" aria-label="原件预览"><div className="delivery-bar"><strong>{detail.name}</strong><button onClick={()=>setDetail(null)}>关闭预览</button></div>
    <p className="hint">{detail.authenticity}。提取状态：{extractionLabel[detail.status]||detail.status}；{detail.chars.toLocaleString()} 字符。{detail.status==='partial'?'当前文本提取有限，完整内容请下载原件。':''}{['ocr_partial','ocr_reviewed_partial'].includes(detail.status)?`本次仅OCR第${detail.text_provenance?.pages?.join('、')||'?'}页，不代表完整正文；数字及原句仍以原件为准。`:''}{['image_only','needs_ocr'].includes(detail.status)?'未执行OCR，不能将当前空文本当作原件内容缺失。':''}</p>
    <div className="field-grid"><label>通用品类<select value={editFamily} onChange={e=>setEditFamily(e.target.value)}>{Object.entries(library.stats?.families||{}).map(([v,n])=><option key={v} value={v}>{v} {n}</option>)}</select></label><div><span>业务门类（可多选）</span>{Object.entries(DOMAINS).map(([v,n])=><label className="check" key={v}><input type="checkbox" checked={editDomains.includes(v)} onChange={e=>setEditDomains(e.target.checked?[...editDomains,v]:editDomains.filter(x=>x!==v))}/>{n}</label>)}</div></div>
    <label>样本备注<textarea value={note} rows={2} onChange={e=>setNote(e.target.value)}/></label><p className="hint">选样状态：{detail.review_status==='preferred'?'优先选用（已保存）':detail.review_status==='avoid'?'停用选样（已保存）':'自动选样'}。优先短件仍需至少250字符及可读文本层。</p><div className="delivery-bar"><button onClick={()=>review('preferred')}>保存并优先选用</button><button onClick={()=>review('avoid')}>保存并停用选样</button><button onClick={()=>review('automatic')}>保存标签</button></div>
    <details><summary>来源与原件校验值</summary><code>{detail.sha256}</code>{detail.sources.map((s,i)=><p key={i}>{s.collection} / {s.case_name}<br/>{s.path}{s.member?' / '+s.member:''}</p>)}</details>
    <pre className="source-text">{detail.text||'本件没有可读文本层，请查看原件。'}</pre>
   </section>}</div>
   <div className="library-pagination"><button disabled={offset===0||busy} onClick={()=>setOffset(Math.max(0,offset-20))}>上一页</button><span>{result.total?`${offset+1}–${Math.min(offset+20,result.total)}`:'0'}</span><button disabled={offset+20>=result.total||busy} onClick={()=>setOffset(offset+20)}>下一页</button></div>
  </>}
 </details>;
}
