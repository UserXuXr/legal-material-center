import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {newProject} from '../online/nonlit/model.js';
import {bindings,cleanFacts} from '../online/nonlit/body-facts.js';
import {composeBodyPack} from '../online/nonlit/body-compose.js';

const example=JSON.parse(await fs.readFile(new URL('../online/public/examples/nonlit-review-batch.json',import.meta.url)));
const pick=(domain,id)=>example.cases.find(c=>c.project.domain===domain).facts.records.find(r=>r.id===id);
const account=pick('finance','FIN-04');
const values=bindings(newProject('finance'),{records:[account]},account);
assert.equal(values.file_version,'更正页');
assert(!values.excerpt.includes('南堤'));
assert.equal(values.missing,'回拨确认单');
assert.equal(bindings(newProject(),{records:[account]},pick('ma','MA-01')).action_date,'2026-12-01');
const source={source_id:'2'.repeat(64),source_start:0,source_name:'示例',quote_sha256:'3'.repeat(64),voice:'business',domains:['*'],statuses:['*'],topics:['*'],kinds:['email']};
const unit=(id,pattern,match_any)=>({...source,id,pattern,match_any});
const corpus={hash:'1'.repeat(64),units:[
 unit('fallback','{{title}}，请核实{{detail}}'),
 unit('gate','自提车进闸{{detail}}',['仓储费','自提']),
 unit('project','统一项目代码{{detail}}',['项目代码','项目备案变更']),
 unit('wire','{{file_version}} {{excerpt}} {{action_note}}',['收款账户']),
]};
for(const entry of example.cases){
 const {project}=entry,facts=cleanFacts(entry.facts,project);
 const pack=await composeBodyPack(project,corpus,{facts,keys:['email']});
 const message=id=>pack.documents[0].messages.find(m=>m.subject.startsWith(id));
 if(project.domain==='finance'){
  assert(!message('FIN-05').body.includes('进闸'));
  assert(message('FIN-04').body.includes('东堤支行'));
  assert(message('FIN-04').date.startsWith('2026-12-04'));
  assert(message('FIN-08').body.includes('统一项目代码'));
  const sparse=structuredClone(account);delete sparse.history;
  const single=await composeBodyPack(project,corpus,{facts:{...facts,records:[sparse]},keys:['email']});
  assert.equal(single.generation.documents[0].fragments[0].unit_id,'fallback');
 }
 if(project.domain==='compliance'){
  assert(!message('COM-06').body.includes('项目代码'));
  assert(message('COM-05').body.includes('进闸'));
 }
}
console.log('PASS 业务动作、撤回版本、缺失字段与邮件时序');
