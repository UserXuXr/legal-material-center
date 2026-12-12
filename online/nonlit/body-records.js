// These sections reproduce only current-case supporting records. No extra rows or
// history are manufactured when the fact ledger has not supplied them.
export const materialStates={received:'已收件',partial:'不完整副本',draft:'草稿',missing:'未取得',withdrawn:'撤回版本',confirmed:'已核对'};
export function materialLabel(m){return [m.id,m.name,m.version,m.date||'原件日期未载',materialStates[m.status]].filter(Boolean).join(' / ');}
const table=(headers,rows,widths)=>({type:'table',headers,rows,widths});

export function supportingBlocks(key,records){
 const blocks=[];
 for(const r of records){
  const materials=r.materials||[],history=r.history||[];
  if(materials.length){
   const chosen=key==='request'?materials.filter(m=>['missing','partial','draft'].includes(m.status)):materials;
   if(chosen.length){
    blocks.push({type:'heading',text:r.id+' 对应材料'});
    const quotes=key!=='request'&&key!=='index';
    blocks.push(table(quotes?['原文件及版本','收件状态','原记录摘录']:['待补文件及版本','当前范围'],chosen.map(m=>quotes?[materialLabel(m),materialStates[m.status],m.excerpt||'本轮未附正文摘录']:[materialLabel(m),materialStates[m.status]]),quotes?[3,1,6]:[3,1]));
   }
  }
  // A handover or investigation keeps the intermediate steps instead of turning
  // them into a single inferred result. Other genres use their own fact wording.
  if(history.length&&['response','handover','incident','remediation','closing','drawdown'].includes(key)){
   blocks.push({type:'heading',text:r.id+' 原动作记录'});
   blocks.push(table(['日期','经办','动作','原记录'],[...history].sort((a,b)=>a.date.localeCompare(b.date)).map(h=>[h.date,h.actor,h.action,h.detail]),[1.4,1.3,1.8,5.5]));
  }
 }
 return blocks;
}

export function attachLedgerRecords(document,records){
 if(!records.some(r=>r.materials?.length||r.history?.length))return;
 document.columns.push({key:'materials',label:'对应原件与版本',type:'text',width:60},{key:'history',label:'经办及历史动作',type:'text',width:65});
 document.rows=document.rows.map(row=>{const r=records.find(r=>r.id===row.id);return {...row,materials:(r.materials||[]).map(materialLabel).join('\n'),history:(r.history||[]).map(h=>[h.id,h.date,h.actor,h.action,h.detail].join(' / ')).join('\n')};});
}
