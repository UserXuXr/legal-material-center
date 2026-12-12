import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {tonePattern,toneSeed} from '../online/nonlit/tone.js';
import {publicLibrary,composeInBrowser} from '../online/nonlit/browser-library.js';
import {cleanPack} from '../online/nonlit/export.js';
import {bindings} from '../online/nonlit/body-facts.js';
import {validateRequest} from '../online/shared/adapters.js';

const units=(await publicLibrary()).units;
for(const invalid of [-1,1.5,null,false,'-2','x',4294967296])assert.throws(()=>toneSeed(invalid));
assert.equal(toneSeed('0'),0);
const slots=s=>s.match(/\{\{\w+\}\}/g);
const missed=[];
for(const u of units)for(const kind of u.kinds){
 const variants=new Set();
 for(let seed=0;seed<80;seed++){
  const pattern=tonePattern(u.pattern,kind,seed,'qa',u.voice,'abc');
  assert.deepEqual(slots(pattern),slots(u.pattern));
  variants.add(pattern);
 }
 if(['interview','email'].includes(kind)&&variants.size<3)missed.push(u.id);
}
assert.deepEqual(missed,[]);
const data=JSON.parse(await fs.readFile('online/public/examples/nonlit-review-batch.json','utf8'));
const compose=seed=>composeInBrowser({...data,tone_seed:seed});
const a=await compose(27),b=await compose(834),again=await compose(27);
assert.deepEqual(a,again);
assert.deepEqual(await validateRequest(a.batch),[]);
for(const [i,p] of a.packs.entries()){
 assert.deepEqual(cleanPack(p),p);
 assert.equal(p.generation.tone_seed,27);
 const q=b.packs[i];
 assert.equal(q.generation.facts_hash,p.generation.facts_hash);
 assert.deepEqual(q.generation.documents.map(d=>d.fragments),p.generation.documents.map(d=>d.fragments));
 for(const [j,d] of p.documents.entries()){
  const other=q.documents[j];
  if(d.kind==='ledger')assert.deepEqual(d,other);
  if(d.kind==='interview'||d.kind==='email'){
   assert.notDeepEqual(d,other);
   for(const f of p.generation.documents[j].fragments){
    const u=units.find(u=>u.id===f.unit_id),r=p.facts.records.find(r=>r.id===f.record_id);
    const values=bindings(p.project,p.facts,r);
    for(const k of slots(u.pattern))for(const record of [d,other]){
     const text=d.kind==='email'?record.messages.find(m=>m.subject.startsWith(r.id+' / ')).body:record.dialogue.map(x=>x.question+'\n'+x.answer).join('\n');
     assert(text.includes(values[k.slice(2,-2)]));
    }
   }
  }
 }
}
assert(a.batch.documents.every(d=>d.payload.authoring.tone_seed===27));
const override=structuredClone(data);override.cases[0].options.tone_seed=0;
const result=await composeInBrowser({...override,tone_seed:2});
assert.deepEqual(result.packs.map(p=>p.generation.tone_seed),[0,2,2]);
const auto=await composeInBrowser(data);
assert.deepEqual(auto,await compose(auto.packs[0].generation.tone_seed));
console.log('PASS 语气变化、事实及引用保留、自动种子回放与逐案覆盖');
