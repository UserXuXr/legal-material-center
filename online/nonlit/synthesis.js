import {buildPack,day,money} from './model.js';
import {cleanBusiness,businessBlocks} from '../business/model.js';

const para=text=>({type:'paragraph',text}),heading=text=>({type:'heading',text});
const table=(headers,rows,widths=headers.map(()=>1))=>({type:'table',headers,rows,widths});
const hash=s=>{let n=2166136261;for(const c of s)n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0;};
export const documentChars=d=>businessBlocks(d).map(b=>b.type==='table'?[b.headers.join(''),...b.rows.map(r=>r.join(''))].join(''):b.text).join('').replace(/\s/g,'').length;
const docFamily=d=>d.kind==='interview'?'G05':d.kind==='email'?'G06':/-request$|-response$/.test(d.id)?'G05':d.id.endsWith('-policy')?'G02':d.id.endsWith('-terms')?'G03':d.id.endsWith('-controls')?'G08':/-debts$|-customers$/.test(d.id)?'G07':d.id.endsWith('-handover')?'G04':'G14';

function choose(profiles,doc,p,edition,used){
 const family=docFamily(doc),manual=profiles.filter(s=>s.family===family&&s.manual);let eligible=manual.length?manual:profiles.filter(s=>s.family===family&&s.domains.includes(p.domain));
 if(!manual.length){
  const rx=doc.kind==='interview'?/访谈|陈述|询问|Interview/i:doc.id.endsWith('-response')?/答复|回复|说明|Response/i:doc.id.endsWith('-request')?/问卷|DDQ|questionnaire|request/i:null;
  if(rx){const matching=eligible.filter(s=>rx.test(s.name));if(matching.length)eligible=matching;else return null;}
 }
 const pool=(eligible.length?eligible:profiles.filter(s=>s.family===family)).filter(s=>!used.has(s.similar_group||s.id));
 const candidates=pool.length?pool:eligible;
 if(!candidates.length)return null;
 const preferred=candidates.filter(s=>s.review_status==='preferred'),ordered=[...(preferred.length?preferred:candidates)].sort((a,b)=>a.id.localeCompare(b.id));
 const source=ordered[(hash(doc.id)+edition-1)%ordered.length];used.add(source.similar_group||source.id);return source;
}

function records(p,edition,count){
 const soft=p.variant==='software';
 const routes=p.variant==='software'?['客户支持','接口适配','版本发布','云环境维护','报表核对','许可续费']:['例行保养','备件入库','客户返修','生产排班','工单结转','物流签收'];
 const owners=['业务部','财务部','信息部','采购部','运营部','档案室'];
 const notes=[
 '按原计划处理，值班同事接手；经办人次日补了交接备注。',
 '例会提前半小时，汇总仍使用前一日导出，下午新增行未进本轮表。',
 '系统导出超时后重新运行，前一文件已留档，两个文件覆盖期间相同。',
 '附件页数与登记一致；名称沿用旧项目简称，编号已在备注中对应。',
 '业务按工单关闭日统计，财务按入账日统计，月末边界有一日差异。',
 '对方经办人休假，由同组同事转交；目前仅收到收件回复。',
 '原条目撤销后重建，关联原编号；本行记录操作过程，未新增一笔交付。',
 '现场仍在正常作业，抽点与出入库同时发生，复点结果另存。',
 '附件清单列有该件，档案室本轮只发封面，后续需补正文。',
 '晚班人员通过工作群补充说明，未逐项核对全部历史情况。',
 '常规耗材费用本周一起报销，合同节点与实际服务日期分别保留。',
 '本行随部门日报提供，次日上午改正了简称，没有调整原业务日期。'
 ];
 return Array.from({length:count},(_,i)=>({id:'OPS-'+String(edition).padStart(2,'0')+'-'+String(i+1).padStart(3,'0'),date:day(p,-60+Math.floor(i*58/Math.max(1,count-1))),
  route:routes[(i+edition)%routes.length],owner:owners[(i*5+edition)%owners.length],
  amount:Math.round(p.amount*100/(57+(i%17)))+(i*137)%10000,
  note:`${soft?'服务环境':'作业区域'} ${String.fromCharCode(65+(i%5))}-${String(i%12+1).padStart(2,'0')}，${['早班','日班','晚班'][i%3]}交接：`+notes[(i*7+edition)%notes.length]+['原文件随部门日报提供。','另附经办人的补记，原日期未改。','对应工单已在本部门留存。','会议版未展示全部列。','本条没有新增项目金额。'][Math.floor(i/3)%5],status:i%13===0?'本轮缺正文':i%11===0?'撤销后另建':i%7===0?'导出重试':i%5===0?'有更正备注':'正常记录'}));
}

function interviewAdditions(p,events,style,raw){
 const soft=p.variant==='software';
 const exchanges=[
 ['这周的工作能按一天的顺序讲一下吗？',`早上先看${soft?'客户支持队列':'生产排班'}，再把昨天没关的单分下去。项目资料一般下午才整理。大家总觉得我手里有总表，其实财务、业务、系统各有一份，我拿到的是他们愿意先发的那版。`],
 ['表是谁导出来的，您自己改过哪些地方？','我改过列宽、把简称写全，还加了几条经办备注。数字没有由我统一重算。有一版为了开会隐藏了几列，导出原表还在，不能用会议截图反推原表没有那些行。'],
 ['能找一条平常业务单说说吗？',`${events[3].id}那条是${events[3].route}，日期是${events[3].date}，由${events[3].owner}登记。当天没发生什么特别的争执，就是人手不够，交接文字第二天才补。我把这条也留下了，免得只看例外单以为每次都异常。`],
 ['谁会收到您发的汇总？他们一般回什么？','业务负责人通常只看自己负责的一段。有人回复“收到”，有人直接改Excel然后重发，很少会把所有附件逐页确认。财务还会问我统计截止到几点，我以前没在邮件里写那么细。'],
 ['有没有一开始说错，后来又改过的？','有。原来我以为文件名字相同就是同一版。后来发现一个是扫描件，一个是别人复制出来的可编辑稿，末页不一样。我先前的邮件没撤回，后来又发一封补充，把两个名字和收件时间列清楚。'],
 ['例会记录能不能当作全部部门已经确认？','会上会让各部门说一下进度，但赶时间的时候只说最急的两三件。有同事没参加，事后别人转述给他。记录人也不是每个事项的经办人，我一般只确认自己说过的话。'],
 ['附件没找到时，通常怎么继续办？','先在目录写暂缺，再找保管部门。有人会先发手机拍的封面，说正文在另一台电脑。业务照常做，项目资料晚一点补，这两个进度不一定同步。不能因为目录里有名字就说我们已经看过正文。'],
 ['系统导出为什么有两份？',`${events[2].id}附近那次，连接中途断过，重新导了一遍。第二份多了导出时间和几条备注，不是又做了一遍业务。有同事担心漏行，把两份都传了，没人当时做去重。`],
 ['平时会用聊天代替正式邮件吗？','急的时候会，通常是约时间、问谁在现场、让人找附件。谈到范围或付款，我会转给负责的人。群里一句“可以”可能只是可以安排会议，得把前后几条一起看。'],
 ['把业务日期和表格日期分开说一下？','业务发生日是经办人填的，导出时间是系统带的，收件时间是我收到邮件那天。跨月那几笔，业务已经关单但财务还没入账。以前汇总只有一列日期，后来加过说明。'],
 ['如果同事说“已经好了”，您会怎么记？','我会问好了是申请交了，还是结果出来了。有的同事嫌我问得细，说先写完成再补材料。我现在保留他们原来的话，自己的跟进栏再写要补哪一件，不直接把原话改掉。'],
 ['您今天哪些回答需要别人再确认？','财务数字、最终签署和第三方是否有权限这些我都不能一个人确认。现场排班、我发出的邮件和我亲手收到的附件可以回去核。今天说错的地方我会补一封邮件，留着本次记录。'],
  ['您说的“原表”到底是哪个文件？','我说原表，有时候是部门第一次给我的Excel，不一定就是系统第一次生成的文件。财务那份有导出批次，业务这份是经办人一直维护的。我们后来才意识到叫法容易混，所以目录另外记了提供人、收到日期和文件名。电脑上的修改时间可能只是下载时间，这个我不敢拿来证明业务什么时候发生。'],
  ['同一个编号在两份表里出现，是同一笔吗？','通常先按编号找，但也遇到过撤销后沿用旧号的。经办人说怕客户找不到，就在备注加了后缀，另一张表没同步。我们现在把前后记录都留下，去找那次实际处理结果。要是只看行数，确实像多做一次。至于是否影响款项，得让财务看银行结果和原凭证，我这里没有直接加总。'],
  ['补写的备注和当时留下的记录能分开吗？','有些可以，系统有创建和修改时间；工作群里后来发的说明也能看到日期。纸上的交接本不一定精确到几点。我会按拿到时的样子扫描，受访人今天解释的内容另记，不会直接加到原件里，让人以为当时就写过。这个习惯是接管后才要求统一的，历史文件还没全部回看。'],
  ['有没有大家觉得普通、项目组后来又问的事？',`比如${soft?'测试环境沿用生产账号简称':'客户寄存件和自有备件放在相邻货位'}，平时熟悉的人知道怎么分，外面的人看表就看不出来。还有周末代班、月末一起报销，都是日常事情。项目组问到后，我们把原来怎么做、谁知道、哪里有登记讲清楚，不是每件都重新做成一份异常说明。`],
  ['赶着开会的时候会怎么处理不确定的数据？','以前会先放一个上周数，旁边写待更新。发出去后有人只复制数字，备注就没跟过去了。现在我宁愿让空格留着，或者连原备注一起给。开会要展示一页的话，完整表仍然另发。哪一版给过谁，我靠邮件回查，不是凭文件夹里排在最下面的那一份判断。'],
  ['这次访谈前，其他人有没有先帮您统一回答？','没有逐题统一。有同事把他能找的附件给我看过，也提醒了几件他觉得容易说混的事。财务在场时，我会让他直接解释数字；他不在时，我只能讲业务上怎么登记。我看过别人的说明，不代表里面每一段都是我亲历。今天如果引用了谁的意见，最好把名字和原话来源另记。'],
  ['材料发出以后，谁负责改正？','原则上谁提供的就请谁更正，项目组负责把对应关系发出来。有时候原经办人调岗了，接手人只能说明现在能找到什么。我们不会让新同事确认他没经历的过程。更正件会写对应原编号，原件继续放着；至于更正影响多大，等资料齐一点再逐项讨论。'],
  ['现在最费时间的环节是什么？','不是把表排好看，是追到真正保管那份材料的人。有些在部门电脑，有些是对方发给某个人的邮箱。会议约好了，人到现场又被客户叫走，访谈得分两段。我们会把没问完的单独列出来，不想为了当天把访谈结束，就把暂时不知道的事写成肯定答复。'],
 ];
 const domain={
 ma:[['客户为什么关心换团队？',`他们平时找的是固定工程师。${soft?'工单和部署环境':'检修排期和备件'}一换联系人就得重新解释，所以业务先讨论怎么保持服务。客户的历史索赔和合同能否转走是另一轮谈的，开会时没全部谈完。`],['实物交接那天准备怎么排？','先按区域点数，仍在使用的不能随便断电搬走。旧标签、租入和客户物品会留在清单上分别注明，不会为了清单看起来干净把历史行删掉。技术和仓库还要分别签自己负责的一段。'],['来参加交接的人都是什么身份？','有本公司的同事，也有合作服务商的人。参会名单为了方便联系放在一起，不能直接当作员工名单。是否随业务转过去，要让人事和采购各自确认；有的人只来说明自己经手的设备或环境，没参加后半段讨论。'],['下一次核对能实际拿出哪些东西？','我能拿出自己发的邮件和部门回件登记，再请仓库或运维按原编号找对应记录。客户和出租人的完整回复得继续追，不是我们自己补一句说明能代替的。回来的东西会按取得时间发，没找到的会把找过哪些地方写清楚。']],
 finance:[['希望用款的日期怎么定的？','经营计划先按供应商预计交货排了时间，资金部再和银行谈。项目组希望早一点，不代表银行已经同意那个日期。我手头是内部排期，正式通知和银行实际处理要看后面的文件。'],['测算表里的收入从哪里来的？','工作台这份是演示输入，业务预算另有底表。客户签了哪些订单、什么时候收钱，要一笔笔核。财务还会扣掉正常采购和人员开支，我不能把营业收入当作可以全部还债的现金。'],['银行要的清单与内部资产表为什么不同？','内部表主要为了盘点和折旧，银行还问权利来源、放在哪里、有无其他安排。旧卡片用过简称，所以经办人先做编号对应。资料还没核完，业务部门只能说明实际使用情况，不能替银行确认这一批已经可以支持放款。'],['下一批准备补哪些底表？','先找资金部要债务的实际余额及银行结果，财务把收入和回款期间拆开，经营计划再给订单对应。模型里演示用的假设会留着，另存替换后的版本，免得大家看着同名表以为一直是实际预测。哪些取得了、哪些还在等，会在目录分别登记。']],
 compliance:[['异常之外，正常维护是怎么做的？','大部分是工单先登记、值班同事处理，结束后补执行情况。客户临时催得急的时候会先电话联系，之后再补系统。调查时把正常样本也留着，方便看哪些是日常习惯，哪些确实偏离了流程。'],['账号名能确定具体是谁吗？','实名账号比较好查，共享或临时账号就不能只看名字。还得对当班的人、接入设备和时间段。有一段日志确实过期了，那段我只知道有人值班，不能补出一个具体操作人。'],['培训签到能说明大家后来怎么做吗？','签到只能看谁登记参加了，内容有没有听全、后来有没有照着做，还得看实际工单。那次有人中途去处理客户服务，后来拿了补训材料。名单上没有把他划掉，但备注留着。我们没把签到名单当成全部控制已经有效运行的证明。'],['后续调查准备怎样补材料？','信息部先说明日志到底覆盖哪些日期，业务找对应工单，人事和值班表帮助确认到场人员。第三方自己经手的部分还得向他们问。找不到的历史记录就写明缺口，后来的测试另做一轮，不回填成当时已经留存的记录。']]
 }[p.domain];
 const items=[...exchanges,...domain];
 return (raw?items:items.slice(0,6)).map(([question,answer],i)=>({question:style%2&&i%7===0?question.replace('？','，有具体例子的话一起说。'):question,answer}));
}

const topicQuestions={
 ma:['那次交易会议，通知、反馈和最终表决分别由谁收？','现场清单里的对象都归公司所有吗？','历史负担目前办到哪一步，您亲眼看到什么？','客户对换团队具体怎么回复的？','预收表后来为什么又改了一版？','盘点或许可目录能说明哪些情况？','维护团队和权利文件之间是怎么对应的？','骨干参加交接会后，有没有分别谈过用工安排？','目前共用的场地和门禁准备怎么处理？','测试时给过哪些数据，生产数据又是谁管？','返修催办和历史费用争议现在是谁跟进？','最早报价时用的是哪一版范围？','各家第三方的回复，您能分别讲一下吗？','过渡支持的人手、费用和结束时间谈过没有？','文件名写着final的那几件后来改过吗？'],
 finance:['预算里哪些是拟借款，哪些是自筹？','债务表是怎么汇起来的，空白余额是什么意思？','历史担保的合同、登记和解除回函都在吗？','拟提供的资产有无租入或客户寄存的？','您听说的债权人顺位安排，依据哪份文件？','业务报表和财务报表的统计期间相同吗？','月末余额之外，日常还要支付哪些钱？','那些拟加回的项目，财务有没有逐项给依据？','订单、未签机会和演示假设是怎样分开的？','现在只有开户信息，还是也拿到了账户安排的确认？','内部希望用款时间和正式提款通知是什么关系？','日常系统能否直接导出约定要报的指标？','历史债务延期的邮件，后面是否另签过文件？','资料里的主体、资产和账户所在地分别怎么记？','旧债清偿和释放文件里还有哪些附页没找齐？'],
 compliance:['现在各部门手里的制度是同一版吗？','合同上的供应商与实际到场团队有什么差别？','业务表和后台各自保存什么数据？','老客户当时收到的条款与今天页面一样吗？','临时维护账号平时如何分配、撤销？','紧急服务有没有先做、后补审批的情况？','本轮日志究竟覆盖哪些时间和系统？','服务、发票、付款是怎么一笔笔对应的？','最初线索是谁收到的，转述过程中改过什么？','受访人对哪些内容亲历，哪些只是听说？','发现问题以后，隔离和恢复各做过什么？','监管答复的草稿、正式提交和收件凭据能分开吗？','参加培训的人后来有没有抽查过实际操作？','台账上的已提交申请，后面回查过没有？','无法恢复的历史记录和复核失败项怎么留存？']
};

function emailAdditions(p,events,raw,edition){
 const subjects=['原始表和会议版分别补发','值班安排与资料交接','昨天的导出请先保留','补充一条口径说明','附件缺页，先发手头副本','本周资料回收进度','更正：沿用简称的几处','现场核对时间调整','业务单与财务期间','本轮目录补充说明','第三方回件进度','截止日前最后一批附件'];
 const bodies=[
  `各位，昨天会议用的表隐藏过几列，原始导出一并补发。业务编号没有改，请按编号对应。${events[3].id}仍是正常${events[3].route}记录，备注由经办人次日补充，不要用制表时间替换业务时间。`,
  `周末值班由运营同事接手。${p.contact}不在现场时，找附件可以先联系档案室；具体事实还是请原经办部门确认。交接本里保留了当班事项，日常服务按原计划继续。`,
  `昨晚系统连接中断，导出重跑了一次。两个文件有重叠期间，第二份多了备注和导出时间。请暂时都留着，别直接拼接成两倍业务量。我们今天会把原编号对应发来。`,
  `前表按业务关单日，本次财务表按入账期间。月底有几条跨期，金额未由项目组统一改写。请分别保留日期栏，后续核对时再逐项说明，不用为了让总数相同先补一个差额。`,
  `目录中有两件这次只找到封面，正文仍在原保管部门。先发副本供确认文件名称，当前不算完整收件。上次电话里说“已经找到了”指定位到保管人，不是所有附页已经扫完。`,
  `业务同事上午要去客户现场，下午继续整理。例行维护和本项目补资料共用几个人，回件会分批。请保留上一封的附件列表，缺的我们逐件补，不用反复发一份看起来已齐的总表。`,
  `更正前次邮件的几处简称，原业务编号不变。项目列表里两项名字相近，负责部门不同。已收件的副本仍使用当时名称，新目录加了对应栏；没有把旧件撤掉。`,
  `现场核对改到下午，上午仍有正常作业。需要查看的对象先按区域登记，不能打开的留原因和下次可查看时间。到场签到只记谁参加，不代表每个人确认所有项目。`,
  `财务希望把本次核对范围写清楚：收款、开票、付款指令和银行处理结果各保留原字段。普通耗材和日常维护也在同期发生，不能看到项目期间的所有费用就都计入本项目。`,
  `目录已加一列“本轮取得内容”。有几件在邮件里提过但没有随附件发出，继续列待补。扫描件和可编辑稿并存的保留两条来源，版本是否替代等经办人回复。`,
  `对方经办人今天回复“收到，会转相关部门”。目前我们只记收悉，后续如果收到附条件意见，会连全文一起转发。请不要只转标题或前半句，以免下一位接手时看不到上下文。`,
  `本轮先到这里。截止日以前形成但之后才收到的材料，会分别记录形成日和收件日。旧记录继续留存；这封邮件只说明回收进度，不概括确认签署、放款、交割或整改完成。`
 ];
 const count=raw?12:5;
 return Array.from({length:count},(_,i)=>({from:`${i%3===0?'部门资料员':i%3===1?p.contact:p.reviewer} <${i%3===0?'department':i%3===1?'project':'reviewer'}@example.invalid>`,to:`项目组 <team@example.invalid>`,cc:i%4===0?'档案室 <archive@example.invalid>':'',
  date:day(p,-12+i)+'T'+(i%2?'17:25:00':'10:05:00')+'+08:00',subject:p.project+' / '+subjects[(i+edition-1)%subjects.length],
  body:bodies[(i+edition-1)%bodies.length]+(i%4===2?'\n\n以下为前次邮件中需要保留的部分：\n> 两份文件覆盖期间重叠，先保留原始编号，等对应表后再核对。':''),
  attachments:[],deliveryRecord:''}));
}

function ledgerExpand(d,p,events,raw,style,source){
 const old=d.rows,sourceRows=Number(source?.units?.rows)||0,desired=raw?Math.min(160,Math.max(80,old.length*3,sourceRows)):Math.max(40,old.length);
 const numberCols=d.columns.filter(c=>c.type==='money').map(c=>c.key);
 d.rows=Array.from({length:desired},(_,i)=>{
  const base=structuredClone(old[i%old.length]),ev=events[i%events.length];
  for(const c of d.columns){
   if(c.key==='id')base[c.key]=String(base[c.key]).replace(/\d+$/,String(i+1).padStart(3,'0'));
   else if(c.type==='date')base[c.key]=ev.date;
   else if(c.type==='money'&&base[c.key]!==null)base[c.key]=Math.round(base[c.key]*(.72+((i*17+style)%49)/100))+(i*137)%100;
  }
  // Keep economic columns coherent when varying customer-payment batches.
  if(numberCols.includes('received')){base.unearned=Math.round(base.received*(.19+(i%5)/10));base.refund=i%8===0?Math.round(base.received*.07):0;}
  if(numberCols.includes('balance')&&base.balance!==null)base.balance=Math.min(base.balance,base.limit);
  return {...base,business_date:ev.date,process_ref:ev.id,process_note:ev.note};
 });
 d.columns.push({key:'business_date',label:'原业务日期',type:'date',width:15},{key:'process_ref',label:'过程记录编号',type:'text',width:20},{key:'process_note',label:'经办备注（原口径）',type:'text',width:45});
 d.fields.basis+=' 本表按业务对象或批次逐行保留；日常经营事项与本项目的交易／融资金额不是同一统计范围。';
}

function recordExpand(d,p,events,raw,style,source){
 const key=d.id.split('-').at(-1),n=raw?Math.min(34,20+Math.ceil((source?.chars||3000)/2000)*2):10;
 if(key==='request'){
  d.blocks.push(heading('各部门分批提供说明'),para('资料按原有保管方式提供即可。上午发出的请求与下班前实际取得的内容分别记录；未取得正文、附页或签署页的，在回件中写明目前拿到哪一部分。原始导出中的正常业务行不需删除。'),
   table(['部门','本轮保管及提供安排','经办人原备注'],['董事会办公室','业务部','财务部','信息部','档案室','运营部'].map((x,i)=>[x,['扫描副本与原件借阅分开登记','原业务表和会议版同时保留','沿用账簿期间，不回填业务日期','导出时间及筛选范围另列','历史稿与更正件保留关联','正常值班和补件工作分别排期'][i],events[i].note]),[1,2.4,3]));
 }else if(key==='response'){
  const replies=[
   ['业务部',`这次发的是部门工作表，${p.variant==='software'?'许可和服务环境':'设备和客户物品'}还在日常使用。早期为开会做过一份简表，有些历史行被隐藏但没删除。原导出继续保留，名称变更和工单编号有对应备注。个别经办人本周在客户现场，正在按人回收其手头附件。`],
   ['财务部',`底表按会计期间整理，业务同事提供的是关单日期。普通采购、维护及人员费用仍正常发生，本次不把同期全部款项计作项目付款。已撤销或重发的记录保留原单号和处理过程，尚缺银行结果的仅写已发指令。项目输入的${p.currency} ${money(p.amount)}另作口径，未用其倒推账簿余额。`],
   ['信息部','提供的是本轮筛选导出，系统在部分期间有维护。重试文件可能覆盖相同期间，已把导出批次另记。共享账号对应人员还需值班资料印证；日志未覆盖的日期没有用后补说明写成系统原记录。测试样本与生产数据分开提供。'],
   ['档案室','扫描件由各部门分次送来，文件名中的final沿用提供人原命名。收件时只按页数和清单登记，未逐项确认签署权限及正文是否被替代。本轮缺正文的件已列在跟进栏；如需借原件，仍按借阅登记办理。'],
   ['运营部','本周排班照常，项目访谈与例行维护共用部分人员。晚班交接有次日上午补写的情况。到场、开始作业、结束作业及经办人补记不一定同一天；原表保留各日期，没有为了和访谈时间一致而统一改写。'],
   ['采购部','合同方、收款方与到场团队先按原资料分别列示。有些总包附件没有完整人员名单，业务按服务批次补问。询问进展与已取得文件分别记录，已联系到保管人不等于文件已经发齐。普通耗材和框架合同下的小订单仍按原审批处理。']
  ];
  for(const [dept,text]of (style%2?replies.toReversed():replies))d.blocks.push(heading(dept+'转交备注'),para(text),para('本轮处理记录：'+events[replies.findIndex(x=>x[0]===dept)].note));
 }else{
  const layouts={
   disclosure:['披露底表的形成及更新',['批次','提供时间','提供部门','更新内容及未覆盖部分']],
   closing:['条件附件收件流水',['记录号','日期','经办部门','收件或跟进原备注']],
   handover:['现场及服务交接登记',['登记号','业务日期','区域／经办部门','当班记录']],
   terms:['各轮商业条件沟通留档',['轮次','日期','参加部门','当轮发言及待补材料']],
   security:['资产资料回收及办理过程',['办理批次','记录日期','保管部门','目前取得的内容']],
   drawdown:['用款准备中的逐次核对',['核对号','核对日期','跟进部门','原回复与后续补件']],
   policy:['制度执行表单及日常例外登记',['登记号','日期','使用部门','经办人填报口径']],
   incident:['按原业务日期整理的事件片段',['事件编号','业务日期','记录来源部门','事件原备注']],
   remediation:['整改之外的持续运行及回查',['回查批次','日期','责任部门','当轮执行记录']]
  };
  const [title,headers]=layouts[key]||['部门过程附件',['编号','日期','部门','原备注']];
  const subjects={
   disclosure:['初版范围清单与现行范围的差别','租入或客户物品的标注','客户合同附件回收','人员及服务连续性说明','历史稿与扫描件的对应','预收余额口径补问','原件保管位置核对','本轮新增排除项'],
   closing:['交易授权文件附页','第三方回复全文','签署页与正文版本对应','付款与实际到账凭据','解除范围及权利人回函','人员安排个别确认','过渡服务期限沟通','现场交付清单确认'],
   handover:['区域点数','客户寄存识别','在用设备或环境检查','工单移交','权限迁移准备','备件与资料归档','值班接续安排','交接备注补录'],
   terms:['额度与实际使用额的口径','预算中自筹部分的列示','历史支出是否纳入用途','利息测算起止口径','提款通知希望发送时间','账户资料回收','定期报告字段讨论','条款稿正文和附件核对'],
   security:['资产永久编号与简称','权属附件回收','历史负担摘要','解除申请与回函全文','登记或交付所需资料','账户安排文件','客户应收基础合同','保管位置与原件借阅'],
   drawdown:['借款人通知草稿','主体权限文件','资金用途及预算','拟提供担保资料','账户信息独立确认','第三方办理结果','原件附页回收','放款前核验责任'],
   policy:['临时服务审批单','值班人员交接','资料提供权限','外部人员到场登记','账号到期提醒','紧急服务补办记录','培训签到与补训','抽查失败后的回查'],
   incident:['工单创建','临时维护排班','账号访问记录回收','导出批次对应','重试事件备注','值班人员补充说明','日志覆盖范围','证据副本保管'],
   remediation:['账号撤销申请跟进','权限回查安排','供应商实际服务范围','共享账号人员映射','审批与执行时间对应','验收节点回看','培训后的抽样测试','历史缺口的替代来源']
  }[key]||['本轮资料回收'];
  const states=['提供人说明已在本部门找到副本，项目组尚未取得完整附页。','已发补问，原回复和当前跟进分别保存。','经办人先提供可编辑稿，签署或办理结果另核。','部门值班同事转交，本项仍等原经办人补充。','原材料按历史日期保留，本轮增加收件及更正说明。','项目组已登记此次回件，尚未逐项完成核对。'];
  const notes=events.slice(0,n).map((ev,i)=>({...ev,id:key.toUpperCase()+'-'+String(i+1).padStart(3,'0'),route:subjects[i%subjects.length],note:states[(i+style)%states.length]+' '+['上午例会后补发，原附件名未改。','经办人当天在客户现场，回件分两批。','扫描副本先提供，原件仍由部门保管。','目录中保留早期版本，没有覆盖上一轮。'][Math.floor(i/subjects.length)%4]}));
  d.blocks.push(heading(title),para(`本附件由${p.company}项目组将部门本轮回件按原日期整理。例行经营仍在进行，以下记录含正常处理、补记和重试。收件和执行状态各自保留；本表的形成日为${p.date}。`));
  if(source?.units?.tables===0)d.blocks.push(...notes.map(ev=>para(`${ev.date} / ${ev.id} / ${ev.owner}\n${ev.route}：${ev.note}`)));
  else d.blocks.push(table(headers,notes.map(ev=>[ev.id,ev.date,ev.owner,ev.route+'；'+ev.note]),[1.2,1.1,1,3.8]));
 }
}

export function cleanGeneration(value){
 if(!value||value.mode!=='library-structure-rules'||!['raw','standard'].includes(value.density)||!Number.isInteger(value.edition)||value.edition<1||value.edition>9999||!Array.isArray(value.documents)||value.documents.length>100)throw Error('素材合成记录无效');
 const documents=value.documents.map(d=>{
  if(typeof d.document_id!=='string'||d.document_id.length>100||!Number.isInteger(d.before_chars)||!Number.isInteger(d.after_chars)||d.before_chars<0||d.after_chars<0||d.after_chars>1e6)throw Error('文档合成记录无效');
  let source=null;
  if(d.source){if(!/^[a-f0-9]{64}$/.test(d.source.id)||typeof d.source.name!=='string'||d.source.name.length>400||!/^G\d{2}$/.test(d.source.family))throw Error('样本记录无效');source={id:d.source.id,name:d.source.name,family:d.source.family,chars:Number(d.source.chars)||0};}
  return {document_id:d.document_id,before_chars:d.before_chars,after_chars:d.after_chars,source};
 });
 return {mode:value.mode,density:value.density,edition:value.edition,documents};
}

export function buildLibraryPack(input,profiles,options={}){
 const pack=buildPack(input),p=pack.project,density=options.density||'raw',edition=options.edition||1;
 if(!['raw','standard'].includes(density)||!Number.isInteger(edition)||edition<1||edition>9999)throw Error('合成篇幅或轮换批次无效');
 if(!Array.isArray(profiles)||profiles.length>10000)throw Error('素材样本列表无效');
 const valid=profiles.filter(s=>/^[a-f0-9]{64}$/.test(s.id)&&typeof s.name==='string'&&Array.isArray(s.domains)&&s.review_status!=='avoid');
 if(!valid.length)throw Error('尚无可用样本。请连接本地素材库并检查筛选范围。');
 const events=records(p,edition,160),used=new Set(),meta=[];
 pack.documents=pack.documents.map(doc=>{
  const d=structuredClone(doc),before=documentChars(d),source=choose(valid,d,p,edition,used),style=hash((source?.id||doc.id)+edition),raw=density==='raw';
  if(d.kind==='interview'){
   // Follow-ups ask about work actually done; they do not supply legal conclusions.
   d.dialogue=d.dialogue.map((q,i)=>({...q,question:i===0?q.question:topicQuestions[p.domain][i-1]}));
   d.dialogue.push(...interviewAdditions(p,events,style,raw));
   if(style%3===0)d.blocks.unshift(para('记录员备注：访谈中财务同事接电话离席一段，回来后补充了统计期间；受访人指认的附件另按实际取得情况登记。'));
  }else if(d.kind==='email'){
   d.messages.push(...emailAdditions(p,events,raw,edition));d.messages.sort((a,b)=>a.date.localeCompare(b.date));
  }else if(d.kind==='ledger')ledgerExpand(d,p,events,raw,style,source);
  else recordExpand(d,p,events,raw,style,source);
  const cleaned=cleanBusiness(d);meta.push({document_id:d.id,before_chars:before,after_chars:documentChars(cleaned),source:source?{id:source.id,name:source.name,family:source.family,chars:source.chars}:null});return cleaned;
 });
 pack.generation=cleanGeneration({mode:'library-structure-rules',density,edition,documents:meta});return pack;
}
