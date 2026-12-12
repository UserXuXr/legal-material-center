import rows from './writing.json' with {type:'json'};
import {digest} from '../shared/batch.js';
import {composeBodyPack,composeBodyBatch} from './body-compose.js';

export const kindLabels={request:'资料请求',response:'书面答复',interview:'访谈',email:'邮件',index:'目录',ledger:'明细台账',disclosure:'披露',closing:'交割',handover:'交接',terms:'融资条件','terms-intro':'融资概况',security:'担保',drawdown:'提款',policy:'制度',incident:'事件调查',remediation:'整改'};
export const topicLabels={'*':'通用',access:'权限',account:'账户',authorization:'审批授权',budget:'预算',cashflow:'现金流',consent:'同意函',debt:'借款',log:'日志',ordinary:'日常经营',payment:'收付款',personnel:'人员',rights:'权属',scope:'范围',security:'担保',training:'培训',vendor:'供应商',version:'版本'};
const format=(list,map)=>list.map(k=>map[k]).join('、');
let cached;
export function publicLibrary(){
  // Online trace fields locate the public writing pattern, never a private source.
  return cached??=Promise.all(rows.map(async(row,index)=>{
    const id='U'+String(index+1).padStart(3,'0');
    const subject=row.match_any?.slice(0,2).join('、')||format(row.topics,topicLabels);
    return {...row,id,source_name:'公开写法 '+id+' · '+subject,
      source_id:await digest({type:'public-writing/1',row}),source_start:0,
      quote_sha256:await digest(new Blob([row.pattern]))};
  })).then(async units=>({units,hash:await digest(rows)}));
}
export async function publicPanelData(){
  const {units}=await publicLibrary();
  return [{writing:{units:units.length}},{profiles:units}];
}
export async function composeInBrowser(request){
  const corpus=await publicLibrary();
  if(request?.schema_version==='nonlit-compose-batch/2')return composeBodyBatch(request,corpus);
  if(request?.schema_version!=='nonlit-compose/2')throw Error('不支持的非诉合成清单版本');
  return {pack:await composeBodyPack(request.project,corpus,{...request.options,facts:request.facts,keys:request.keys})};
}
