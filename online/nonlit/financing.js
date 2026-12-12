import {cleanProject} from './model.js';

export function calculateFinancing(input,scenario=1){
 const p=cleanProject(input);if(![1,2].includes(scenario))throw Error('情景须为1或2');
 const a=scenario===1?{growth:.06,margin:.22,capex:.06,wc:.02}:{growth:-.08,margin:.14,capex:.08,wc:.04};
 let balance=p.amount,revenue=p.amount*2;const years=[];
 for(let i=1;i<=p.years;i++){
  revenue*=1+a.growth;const opening=balance,ebitda=revenue*a.margin,capex=revenue*a.capex,wc=revenue*a.wc,cash=ebitda-capex-wc,interest=opening*p.rate/100,principal=Math.min(opening,p.amount/p.years);
  balance=Math.max(0,opening-principal);years.push({year:i,opening,revenue,ebitda,capex,wc,cash,interest,principal,closing:balance,dscr:cash/(interest+principal),remaining:cash-interest-principal});
 }
 return {project:p,assumptions:a,years};
}
export async function financingWorkbook(input){
 const {project:p,assumptions:a,years}=calculateFinancing(input);
 if(p.domain!=='finance')throw Error('融资测算仅用于融资项目');
 const {default:ExcelJS}=await import('exceljs'),wb=new ExcelJS.Workbook();
 wb.creator='非诉材料工作台';wb.calcProperties.fullCalcOnLoad=true;
 const inputs=wb.addWorksheet('假设输入'),schedule=wb.addWorksheet('偿债测算');
 inputs.columns=[{width:26},{width:28},{width:4},{width:20},{width:20}];
 inputs.getCell('A2').value=p.project+'融资测算';inputs.getCell('A2').font={size:15,bold:true};
 const values=[['项目',p.project],['币种',p.currency],['融资本金',p.amount],['测算年利率',p.rate/100],['预测年限',p.years],['情景选择（1基准／2下行）',1]];
 values.forEach((v,i)=>{inputs.getCell(i+3,1).value=v[0];inputs.getCell(i+3,2).value=v[1];});
 inputs.getCell('A10').value='基期营业收入';inputs.getCell('B10').value=p.amount*2;
 for(const [row,label,key]of [[11,'营业收入增长率','growth'],[12,'EBITDA利润率','margin'],[13,'资本开支／收入','capex'],[14,'营运资金增加／收入','wc']]){
  inputs.getCell(row,1).value=label;inputs.getCell(row,4).value=a[key];inputs.getCell(row,5).value=calculateFinancing(p,2).assumptions[key];
  inputs.getCell(row,2).value={formula:`CHOOSE(B8,D${row},E${row})`,result:a[key]};
 }
 inputs.getCell('D9').value='基准情景';inputs.getCell('E9').value='下行情景';
 inputs.getCell('A16').value='每年计划偿还本金';inputs.getCell('B16').value={formula:'B5/B7',result:p.amount/p.years};
 inputs.getCell('A19').value='数据性质';inputs.getCell('B19').value='合成测算假设，非实际报表；与材料中未实际放款的状态分别理解。';
 inputs.getCell('A20').value='口径';inputs.getCell('B20').value='按期初本金测算全年利息，等额本金。未模拟税、费用及提款时点；不作为最终授信或法律结论。';
 inputs.getCell('A21').value='使用';inputs.getCell('B21').value='蓝字为可调整输入；B8切换情景。修改后在支持公式计算的Excel或LibreOffice中重新计算。';
 inputs.getCell('A22').value='假设来源';inputs.getCell('B22').value='本金、利率及年限取自本项目；收入与情景参数为本工作台的演示假设，应以真实底表替换。';
 inputs.getCell('B8').dataValidation={type:'list',allowBlank:false,formulae:['"1,2"']};
 for(const [cell,type,min,max]of [['B5','decimal',.01,1e11],['B6','decimal',0,.3],['B7','whole',1,10]])inputs.getCell(cell).dataValidation={type,operator:'between',allowBlank:false,formulae:[min,max],showErrorMessage:true,errorStyle:'stop',errorTitle:'输入无效',error:'请输入约定范围内的有效数值。'};
 inputs.getCell('B6').numFmt='0.00%';
 for(let r=11;r<=14;r++)for(const c of [2,4,5])inputs.getCell(r,c).numFmt='0.0%';
 for(const address of ['B5','B10','B16'])inputs.getCell(address).numFmt='#,##0.00';
 for(const addr of ['B5','B6','B7','B8','B10',...Array.from({length:4},(_,i)=>'D'+(i+11)),...Array.from({length:4},(_,i)=>'E'+(i+11))])inputs.getCell(addr).font={color:{argb:'FF2457A6'}};
 for(let r=19;r<=22;r++){inputs.getRow(r).height=44;inputs.getCell(r,2).alignment={wrapText:true,vertical:'top'};}
 schedule.getCell('A2').value='偿债与现金流预测（'+p.currency+'）';schedule.getCell('A2').font={size:15,bold:true};
 schedule.columns=[{width:9},...Array.from({length:11},()=>({width:19})),{width:24}];
 schedule.getRow(4).values=['年度','期初本金','营业收入','EBITDA','资本开支','营运资金增加','还本付息前现金流','利息','偿还本金','期末本金','DSCR','还本付息后现金','情景结果'];
 const guard=(i,formula,result)=>({formula:`IF(A${i}<='假设输入'!B7,${formula},"")`,...(result===undefined?{}:{result})});
 for(let n=1;n<=10;n++){
  const r=n+4,x=years[n-1];schedule.getCell(r,1).value=n;
  const formulas=[n===1?"'假设输入'!B5":`J${r-1}`,n===1?"'假设输入'!B10*(1+'假设输入'!B11)":`C${r-1}*(1+'假设输入'!B11)`,`C${r}*'假设输入'!B12`,`C${r}*'假设输入'!B13`,`C${r}*'假设输入'!B14`,`D${r}-E${r}-F${r}`,`B${r}*'假设输入'!B6`,`MIN(B${r},'假设输入'!B16)`,`MAX(0,B${r}-I${r})`,`G${r}/(H${r}+I${r})`,`G${r}-H${r}-I${r}`,`IF(L${r}<0,"现金不足","测算现金非负")`];
  const results=x?[x.opening,x.revenue,x.ebitda,x.capex,x.wc,x.cash,x.interest,x.principal,x.closing,x.dscr,x.remaining,x.remaining<0?'现金不足':'测算现金非负']:Array(12).fill('');
  formulas.forEach((f,j)=>{schedule.getCell(r,j+2).value=guard(r,f,results[j]);schedule.getCell(r,j+2).numFmt=j===9?'0.00"x"':j===11?'General':'#,##0.00;[Red](#,##0.00)';});
 }
 schedule.views=[{state:'frozen',ySplit:4,xSplit:1}];schedule.autoFilter='A4:M14';
 schedule.getRow(4).height=34;
 for(const sh of [inputs,schedule]){
  sh.eachRow(row=>{row.alignment={wrapText:true,vertical:'top'};if(!row.height)row.height=25;});
  sh.getRow(sh===inputs?9:4).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE9EDE8'}};
  sh.pageSetup={paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0};
 }
 return new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
