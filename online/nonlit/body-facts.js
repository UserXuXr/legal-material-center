import {cleanProject,day,money} from './model.js';
import {digest} from '../shared/batch.js';

export const FACT_SCHEMA='nonlit-facts/2';
export const states={pending:'待核',received:'仅收件',confirmed:'已核对',cancelled:'已撤销',draft:'草稿',approved:'已批准',completed:'已完成'};
const pick=(p,key)=>p.variant==='software'?key[1]:key[0];
export function defaultFacts(input){
 const p=cleanProject(input),A=p.amount;
 const f=(id,topic,title,owner,offset,status,amount,detail,question)=>({id,topic,title,owner,date:day(p,offset),status,amount:amount===0?null:Math.round(amount*100),detail,question});
 const shared=[
  f('DOC-02','version','正文与附页版本对应','档案室',-6,'pending',0,'同名可编辑稿和扫描件的末页不同；保管人只确认发件日期，尚未确认替代关系。','两份同名文件的末页不一样，后来找谁核过？'),
  f('OPS-06','ordinary',pick(p,['例行保养与晚班交接','例行维护与值班交接']),'运营部',-5,'completed',A*.0017,'正常服务继续进行，晚班记录次日上午补齐，业务时间与补记时间分别留存。','那天正常业务有没有停，交接记录什么时候补的？'),
  f('GOV-01','authorization','项目会议与专项授权','董事会办公室',-11,'pending',0,'通知和议案已归档；一位参会人通过邮件反馈，正式表决页尚未收齐。','会议以后您实际拿到了哪些文件？'),
 ];
 const records={
  ma:[
   f('AS-017','scope',pick(p,['租入设备与客户寄存件','外包组件与客户部署环境']),'资产管理部',-12,'pending',A*.08,'现场或系统中可见，不等于全部归公司所有；采购附页和第三方文件仍有缺口。','清单上的对象都是公司自己的吗？'),
   f('CU-011','consent','重要客户的服务承接回复','销售部',-9,'received',0,'客户项目经理支持服务连续，并保留历史问题索赔；回复未附授权证明，正式承接范围未确认。','客户当时怎么说的，能把后半段一起讲讲吗？'),
   f('PAY-03','payment','预收款退款指令撤销重发','财务部',-8,'pending',A*.012,'原指令因收款信息不全被撤销，重发件沿用项目号；仅收到银行受理，未取得最终到账结果。','原单和重发单是怎么对应的，钱到底到没到？'),
   f('IP-02','rights',pick(p,['控制程序及合作开发文件','基础组件及外包适配文件']),'研发部',-7,'pending',0,'维护人员能够运行和修改现有程序，合作开发与第三方许可的完整附件尚未找齐。','现在能运行的程序，相关权利文件都在吗？'),
   f('HR-08','personnel','交接参会人与人员安排','人力资源部',-4,'draft',0,'参会名单包含员工和合作服务商，个别安排仍在讨论；未取得所有人员单独签署的文件。','来开交接会的人都是什么身份，个人安排后来谈过没有？'),
  ],
  finance:[
   f('BUD-05','budget','资金来源与用途拆分','资金部',-12,'draft',A*1.3,'项目预算包括拟融资和自筹投入，历史经营支出另表列示；本轮额度仍在沟通，未实际提款。','预算里哪些是拟借款，哪些是自筹？'),
   f('DB-02','debt','存量贷款余额回收','资金部',-10,'pending',A*.32,'部门台账填列余额，另有部分偿还指令；银行最终结果与余额对账尚未取得。','这笔旧债的余额怎么来的，还款指令后有没有结果？'),
   f('SEC-03','security',pick(p,['生产设备既有负担','应收与软件许可权益']),'资产管理部',-9,'pending',A*.12,'旧卡片采用简称，银行仅回复收到解除申请，未确认全部范围或办理完成。','解除申请发出以后，银行实际回了什么？'),
   f('AC-01','account','收付款账户安排','资金部',-8,'received',0,'已取得开户信息；新的控制安排还缺银行书面确认，尚未据此发送正式提款通知。','现在拿到的是开户信息，还是也确认了账户安排？'),
   f('CF-04','cashflow','经营回款与指标输入','财务部',-7,'pending',A*.18,'业务按项目关单日登记，财务按会计期间确认；正常采购和人员开支未从月末余额中全部扣出。','月末数和业务表的日期为什么对不上？'),
  ],
  compliance:[
   f('ACC-01','access','临时维护账号与到期撤销','信息部',-12,'pending',0,'临时服务曾使用共享账号；现仅取得撤销申请，最终停用与权限回查记录尚缺。','这个账号谁用过，撤销以后有没有回查？'),
   f('LOG-03','log','导出重试与实际输出','信息部',-10,'pending',0,'第一次导出超时，随后重试；两份文件覆盖期间重叠，成功输出结果未与事件逐一对应。','两条导出记录是两次输出，还是重跑了一次？'),
   f('VND-02','vendor','合同方与实际服务团队','采购部',-9,'pending',A*.006,'合同由总包签署，到场人员由合作团队提供；服务附件未列全人员和实际接触范围。','合同上的单位和到场的人为什么不一样？'),
   f('PAY-04','payment','维护费用与验收日期','财务部',-8,'pending',A*.009,'付款登记早于验收表签署，合同含预付款节点，验收表可能后补；实际服务范围仍需工单印证。','付款早于验收表，是预付还是后来补的表？'),
   f('TR-05','training','培训参加与运行抽查','合规部',-4,'completed',0,'签到和补训材料已提供，但未覆盖全部临时人员；后续运行抽查尚未完成。','培训名单收齐以后，有没有看过大家实际怎么做？'),
  ],
 }[p.domain];
 return cleanFacts({schema_version:FACT_SCHEMA,project_id:p.id,origin:'synthetic-scenario',records:[...records,...shared]},p);
}
export function cleanFacts(value,input){
 const p=cleanProject(input);
 if(!value||value.schema_version!==FACT_SCHEMA||value.project_id!==p.id||!['synthetic-scenario','user-supplied'].includes(value.origin)||!Array.isArray(value.records)||value.records.length<1||value.records.length>120)throw Error('事实底稿版本、项目编号或事项数量无效');
 const ids=new Set(),materialIds=new Set(),historyIds=new Set(),records=value.records.map(r=>{
  if(!r||Object.keys(r).some(k=>!['id','topic','title','owner','date','status','amount','detail','question','materials','history'].includes(k)))throw Error('事实事项包含不支持的字段');
  const out={};for(const [k,max] of [['id',40],['topic',40],['title',120],['owner',100],['date',10],['status',20],['detail',3000],['question',500]]){
   if(typeof r[k]!=='string'||!r[k].trim()||r[k].length>max||Array.from(r[k]).some(c=>c.charCodeAt(0)<32))throw Error('事实字段无效：'+k);out[k]=r[k].trim();
  }
  if(!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(out.id)||ids.has(out.id))throw Error('事实编号无效或重复');ids.add(out.id);
  if(!/^[a-z][a-z-]+$/.test(out.topic)||!states[out.status])throw Error('事实主题或状态无效');
  if(!/^\d{4}-\d\d-\d\d$/.test(out.date)||Number.isNaN(Date.parse(out.date+'T00:00:00Z'))||new Date(out.date+'T00:00:00Z').toISOString().slice(0,10)!==out.date||out.date>p.cutoff)throw Error('事项日期无效或晚于资料截止日');
  if(r.amount!==null&&(!Number.isSafeInteger(r.amount)||r.amount<0||r.amount>1e13))throw Error('事项金额须为非负整数分或null');out.amount=r.amount;
  const field=(v,max,label,empty=false)=>{if(typeof v!=='string'||(!empty&&!v.trim())||v.length>max||Array.from(v).some(c=>c.charCodeAt(0)<32&&c!=='\n'))throw Error(label+'无效');return v.trim();};
  const dated=(v,label)=>{if(typeof v!=='string'||!/^\d{4}-\d\d-\d\d$/.test(v)||Number.isNaN(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v||v>p.cutoff)throw Error(label+'无效或晚于资料截止日');return v;};
  if(r.materials!==undefined){
   if(!Array.isArray(r.materials)||r.materials.length>20)throw Error('每项材料记录不得超过20份');
   out.materials=r.materials.map(m=>{
    if(!m||Object.keys(m).some(k=>!['id','name','date','version','status','excerpt'].includes(k)))throw Error('材料记录字段无效');
    const id=field(m.id,60,'材料编号');if(!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(id)||materialIds.has(id))throw Error('材料编号无效或重复');materialIds.add(id);
    if(!['received','partial','draft','missing','withdrawn','confirmed'].includes(m.status))throw Error('材料收件状态无效');
    const excerpt=field(m.excerpt,3000,'材料摘录',true);if(m.status==='missing'&&excerpt)throw Error('未取得材料不能填入正文摘录');
    return {id,name:field(m.name,200,'材料名称'),date:m.date===null?null:dated(m.date,'材料日期'),version:field(m.version,100,'材料版本',true),status:m.status,excerpt};
   });
  }
  if(r.history!==undefined){
   if(!Array.isArray(r.history)||r.history.length>30)throw Error('每项历史动作不得超过30条');
   out.history=r.history.map(h=>{
    if(!h||Object.keys(h).some(k=>!['id','date','actor','action','detail'].includes(k)))throw Error('历史动作字段无效');
    const id=field(h.id,60,'动作编号');if(!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(id)||historyIds.has(id))throw Error('动作编号无效或重复');historyIds.add(id);
    return {id,date:dated(h.date,'动作日期'),actor:field(h.actor,100,'经办人'),action:field(h.action,150,'动作'),detail:field(h.detail,2000,'动作原记录')};
   });
  }
  return out;
 });
 return {schema_version:FACT_SCHEMA,project_id:p.id,origin:value.origin,records};
}
export async function factsDigest(project,facts){return digest({project:cleanProject(project),facts:cleanFacts(facts,project)});}
export function bindings(p,facts,record){
 const r=record||facts.records[0];
 // Match a quote to one dated, usable version. Never pair a withdrawn draft
 // with the filename of a newer receipt, or infer a missing attachment.
 const latest=rows=>[...rows].sort((a,b)=>(a.date||'').localeCompare(b.date||'')).at(-1);
 const file=latest((r.materials||[]).filter(m=>['received','confirmed','partial'].includes(m.status)&&m.excerpt));
 const last=latest(r.history||[]);
 const missing=(r.materials||[]).filter(m=>m.status==='missing').map(m=>m.name).join('、');
 return {company:p.company,counterparty:p.counterparty,contact:p.contact,reviewer:p.reviewer,project:p.project,cutoff:p.cutoff,date:p.date,
  currency:p.currency,project_amount:money(p.amount),rate:p.rate+'%',years:String(p.years),
  record_id:r.id,title:r.title,owner:r.owner,record_date:r.date,status:states[r.status],amount:r.amount===null?'未涉及金额':money(r.amount/100),detail:r.detail,question:r.question,
  file:file?.name||'',file_version:file?.version||'',excerpt:file?.excerpt||'',missing,
  actor:last?.actor||'',action_date:last?.date||'',action:last?.action||'',action_note:last?.detail||'',
  task_end:{ma:'交割',finance:'提款',compliance:'本轮整改复核'}[p.domain],
  operating_object:p.variant==='software'?'软件许可、客户部署及维护工单':'设备、客户寄存件及维护工单',
  scope:facts.records.map(x=>x.title).join('、'),
  findings:facts.records.slice(0,3).map(x=>x.id+' '+x.title+'：'+x.detail).join('\n'),
  pending:facts.records.filter(x=>['pending','received','draft'].includes(x.status)).map(x=>x.id+' '+x.title).join('；')||'本轮未另列待核项',
  record_count:String(facts.records.length)};
}
