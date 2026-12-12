// These sections reproduce only current-case supporting records. No extra rows or
// history are manufactured when the fact ledger has not supplied them.
export const materialStates={received:'已收件',partial:'不完整副本',draft:'草稿',missing:'未取得',withdrawn:'撤回版本',confirmed:'已核对'};
export function materialLabel(m){return [m.id,m.name,m.version,m.date||'原件日期未载',materialStates[m.status]].filter(Boolean).join(' / ');}
const table=(headers,rows,widths)=>({type:'table',headers,rows,widths});

export function supportingBlocks(key,records){
 // A policy is prospective. Case exhibits belong in the investigation.
 if(key==='policy')return [];
 const blocks=[],files=[],events=[];
 const needs=['missing','partial','draft'];
 for(const r of records){
  for(const m of r.materials||[]){
   const state=materialStates[m.status];
   const name=[m.id,m.name,m.version,m.date].filter(Boolean).join(' / ');
   if(key==='request'||key==='remediation'){
    if(needs.includes(m.status))files.push([r.id,r.owner,name,state]);
   }else if(['closing','drawdown','handover'].includes(key)){
    files.push([r.id,name,state,r.owner]);
   }else if(key==='interview'){
    if(m.excerpt&&['received','partial','confirmed'].includes(m.status))files.push([r.id,name,m.excerpt]);
   }else{
    files.push([r.id,name,state,m.excerpt||'—']);
   }
  }
  if(['response','handover','incident','remediation','closing','drawdown'].includes(key))
   for(const h of r.history||[])events.push([h.date,r.id,h.actor,h.action,h.detail]);
 }
 if(files.length){
  const [title,headers,widths]=['request','remediation'].includes(key)
   ?['待补清单',['事项','经办部门','待补件及版本','现状'],[1.4,1.8,5.2,1.6]]
   :['closing','drawdown','handover'].includes(key)
   ?['交件核对',['事项','文件及版本','收件状态','责任部门'],[1.4,5.2,1.6,1.8]]
   :key==='interview'
   ?['记录员附记 · 可供核对的材料',['事项','文件及版本','原文摘录'],[1.4,3.8,4.8]]
   :['资料明细',['事项','文件及版本','状态','原文摘录'],[1.3,3.2,1.3,4.2]];
  blocks.push({type:'heading',text:title},table(headers,files,widths));
 }
 if(events.length){
  events.sort((a,b)=>a[0].localeCompare(b[0]));
  blocks.push({type:'heading',text:key==='incident'?'事件经过':'经办记录'},
   table(['日期','事项','经办人','动作','原记录'],events,[1.55,1.25,1.4,1.6,4.2]));
 }
 return blocks;
}

export function attachLedgerRecords(document,records){
 if(!records.some(r=>r.materials?.length||r.history?.length))return;
 document.columns.push({key:'materials',label:'对应原件与版本',type:'text',width:60},{key:'history',label:'经办及历史动作',type:'text',width:65});
 document.rows=document.rows.map(row=>{const r=records.find(r=>r.id===row.id);return {...row,materials:(r.materials||[]).map(materialLabel).join('\n'),history:[...(r.history||[])].sort((a,b)=>a.date.localeCompare(b.date)).map(h=>[h.id,h.date,h.actor,h.action,h.detail].join(' / ')).join('\n')};});
}
