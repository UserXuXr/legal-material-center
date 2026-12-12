import React,{useState} from 'react';
import {kindLabels,topicLabels} from './browser-library.js';
import {states} from './body-facts.js';
const fields={question:'问题',detail:'事项说明',title:'事项标题',owner:'经办部门',record_id:'事项编号',record_date:'事项日期',status:'状态',excerpt:'材料摘录',action_note:'经办记录',action:'动作',file:'文件名',file_version:'版本',action_date:'经办日期',actor:'经办人',missing:'待补件',contact:'联系人',reviewer:'复核人',amount:'金额',currency:'币种',project:'项目',company:'公司',counterparty:'对方',rate:'利率',years:'期限',cutoff:'截止日',project_amount:'项目金额',date:'形成日期',task_end:'任务节点',operating_object:'业务对象',scope:'范围',findings:'摘要',pending:'待核事项',record_count:'事项数'};
export default function PublicPanel({library,domain,chosen,onChoose}){
  const [query,search]=useState(''),[kind,filter]=useState(''),[only,setOnly]=useState(false);
  const items=(library.profiles||[]).filter(u=>u.domains.includes('*')||u.domains.includes(domain))
    .filter(u=>(!kind||u.kinds.includes(kind))&&(!only||chosen.includes(u.source_id)))
    .filter(u=>[u.source_name,u.pattern,...(u.match_any||[]),...u.topics.map(t=>topicLabels[t]),...u.kinds.map(k=>kindLabels[k])].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="library-panel">
    <h2>脱敏写法库</h2>
    <p className="hint">按当前业务门类筛选。选中的写法会优先用于匹配的事项，仍需满足文种、状态和材料要求。方括号中的内容来自本案底稿。</p>
    <div className="field-grid">
      <label>搜索写法<input type="search" value={query} onChange={e=>search(e.target.value)} placeholder="如 域名、托盘、提前还款"/></label>
      <label>文种<select value={kind} onChange={e=>filter(e.target.value)}><option value="">全部文种</option>{Object.entries(kindLabels).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
    </div>
    <div className="delivery-bar"><span>匹配 {items.length} 条</span><button aria-pressed={only} onClick={()=>setOnly(!only)}>{only?'查看全部':'仅看已选'}（{chosen.length}）</button>{chosen.length>0&&<button onClick={()=>{onChoose([]);setOnly(false)}}>清空选择</button>}</div>
    <div className="library-results public-writing" key={kind+query+only}>
      {items.map(u=>{
        const selected=chosen.includes(u.source_id);
        return <article className={'library-card'+(selected?' active':'')} key={u.id}>
          <div className="delivery-bar"><strong>{u.source_name}</strong><button aria-pressed={selected} onClick={()=>onChoose(selected?chosen.filter(id=>id!==u.source_id):[...chosen,u.source_id])}>{selected?'取消优先':'优先使用'}</button></div>
          <p>{u.kinds.map(k=>kindLabels[k]).join(' / ')} · {u.topics.map(t=>topicLabels[t]).join('、')} · {u.statuses.map(s=>states[s]||'全部状态').join('、')}</p>
          <div style={{whiteSpace:'pre-wrap',lineHeight:1.9}}>{u.pattern.replace(/\{\{([a-z_]+)\}\}/g,(_,k)=>'〔'+(fields[k]||k)+'〕')}</div>
        </article>;
      })}
      {!items.length&&<p>未匹配到写法，请调整文种或搜索词。</p>}
    </div>
  </section>;
}
