import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {planMigration,normalizePlan,verifyMigration,rollbackPlan,stableStringify} from '../src/account/migrate.mjs';
const digest=value=>createHash('sha256').update(value).digest('hex');
const set=(id,profileId,extra={})=>({room_id:'default',kind:'set',item_id:id,payload:{id,profileId,weight:20,reps:10,day:'2026-01-01',...extra},deleted:false,seq:1});
const tombstone=(kind,id)=>({room_id:'default',kind,item_id:id,payload:{},deleted:true,seq:2});
const HE='legacy-he-1',HE2='legacy-he-2',YU='legacy-yu';
const claims=[{room_id:'default',legacy_profile_id:HE,owner_id:'owner-1'},{room_id:'default',legacy_profile_id:YU,owner_id:'owner-2'}];
const rows=[
  {room_id:'default',kind:'profile',item_id:HE,payload:{id:HE,name:'何'},deleted:false,seq:1},
  {room_id:'default',kind:'profile',item_id:HE2,payload:{id:HE2,name:'何'},deleted:false,seq:2},
  {room_id:'default',kind:'profile',item_id:YU,payload:{id:YU,name:'玉'},deleted:false,seq:3},
  set('s1',HE),set('s2',YU),set('s3',HE2),set('s4','self'),
  {room_id:'default',kind:'movement',item_id:'m1',payload:{id:'m1',name:'自定义'},deleted:false,seq:9},
  tombstone('set','s5'),tombstone('activity','a1'),
];
test('only explicitly claimed profiles are assigned; same names are never merged',()=>{
  const plan=planMigration({rows,claims});
  assert.deepEqual(plan.assignments.map(r=>r.item_id).sort(),['legacy-he-1','legacy-yu','s1','s2'].sort());
  const assigned=plan.assignments.filter(r=>r.kind==='set').map(r=>r.item_id).sort();
  assert.deepEqual(assigned,['s1','s2']);
  const unclaimed=plan.unclaimed.filter(r=>r.kind==='set').map(r=>r.item_id).sort();
  assert.deepEqual(unclaimed,['s3','s4','s5']);
  assert.equal(plan.unclaimed.find(r=>r.item_id==='s4').reason,'UNCLAIMED_PROFILE');
  assert.equal(plan.unclaimed.find(r=>r.item_id==='s5').reason,'NO_PROFILE');
});
test('the second 何 profile stays unclaimed and is not merged by name',()=>{
  const plan=planMigration({rows,claims});
  assert.ok(plan.unclaimed.some(r=>r.item_id===HE2));
  assert.ok(!plan.assignments.some(r=>r.item_id===HE2));
  assert.ok(!plan.assignments.some(r=>r.owner_id==='owner-1'&&r.item_id==='s3'));
});
test('records with no profile and tombstones are preserved as unclaimed evidence',()=>{
  const plan=planMigration({rows,claims});
  assert.equal(plan.summary.tombstones,2);
  for(const id of ['s5','a1'])assert.ok(plan.unclaimed.some(r=>r.item_id===id),id);
  assert.deepEqual(plan.global.map(r=>r.item_id),['m1']);
});
test('assigned payloads keep their original profileId and fields',()=>{
  const plan=planMigration({rows,claims});
  const row=plan.assignments.find(r=>r.item_id==='s1');
  assert.equal(row.owner_id,'owner-1');
  assert.equal(row.payload.profileId,HE);
  assert.equal(row.payload.weight,20);
  assert.equal(row.payload.day,'2026-01-01');
  assert.equal(row.expected_seq,0);
});
test('planning is deterministic and idempotent',()=>{
  const first=normalizePlan(planMigration({rows,claims}));
  const second=normalizePlan(planMigration({rows:structuredClone(rows),claims:structuredClone(claims)}));
  assert.equal(stableStringify(first),stableStringify(second));
});
test('verification accepts an exact copy and rejects any change',()=>{
  const source=rows.map(r=>({kind:r.kind,item_id:r.item_id,deleted:r.deleted,payload:r.payload}));
  assert.equal(verifyMigration({source,migrated:structuredClone(source),digest}).ok,true);
  const tampered=structuredClone(source);
  tampered[3].payload.weight=999;
  const report=verifyMigration({source,migrated:tampered,digest});
  assert.equal(report.ok,false);
  assert.ok(report.problems.some(p=>p.type==='PAYLOAD_CHANGED'));
  const dropped=source.slice(1);
  assert.ok(verifyMigration({source,migrated:dropped,digest}).problems.some(p=>p.type==='MISSING'));
  const flipped=structuredClone(source);
  flipped[0].deleted=true;
  assert.ok(verifyMigration({source,migrated:flipped,digest}).problems.some(p=>p.type==='TOMBSTONE_CHANGED'));
  const extra=[...source,{kind:'set',item_id:'new',deleted:false,payload:{}}];
  assert.ok(verifyMigration({source,migrated:extra,digest}).problems.some(p=>p.type==='UNEXPECTED'));
});
test('rollback removes exactly the rows a run created',()=>{
  const plan=planMigration({rows,claims});
  const rollback=rollbackPlan(plan);
  assert.equal(rollback.length,plan.assignments.length);
  assert.deepEqual(rollback.map(r=>r.item_id).sort(),plan.assignments.map(r=>r.item_id).sort());
  for(const row of rollback)assert.ok(!('payload' in row));
});
test('malformed input is refused instead of silently skipped',()=>{
  assert.throws(()=>planMigration({rows:'x',claims}),/INVALID_INPUT/);
  assert.throws(()=>planMigration({rows,claims:[{legacy_profile_id:HE}]}),/INVALID_CLAIM/);
  assert.throws(()=>planMigration({rows,claims:[...claims,{room_id:'default',legacy_profile_id:HE,owner_id:'owner-9'}]}),/DUPLICATE_CLAIM/);
  assert.throws(()=>planMigration({rows:[...rows,rows[3]],claims}),/DUPLICATE_ROW/);
  assert.throws(()=>planMigration({rows:[{kind:'weird',item_id:'x'}],claims}),/UNKNOWN_KIND/);
  assert.throws(()=>verifyMigration({source:[],migrated:[]}),/INVALID_DIGEST/);
});
