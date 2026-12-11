import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {planMigration,normalizePlan,verifyMigration,rollbackPlan,reconcilePending,stableStringify,legacyManualHealthRows,legacyCompanionBackup} from '../src/account/migrate.mjs';
const digest=value=>createHash('sha256').update(value).digest('hex');
const set=(id,profileId,extra={})=>({room_id:'default',kind:'set',item_id:id,payload:{id,profileId,weight:20,reps:10,day:'2026-01-01',...extra},deleted:false,seq:1});
const tombstone=(kind,id)=>({room_id:'default',kind,item_id:id,payload:{},deleted:true,seq:2});
const HE='legacy-he-1',HE2='legacy-he-2',YU='legacy-yu';

test('manual health migration preserves profile, meals, nutrition snapshot and tombstone without touching the original',()=>{
  const health='gym-map-health-local-v1', day='2026-12-10', removed='2026-12-11';
  const owner='aaaaaaaa-0000-4000-8000-00000000000a';
  const row={values:{carb:0,water:350,sleep:7.5},target:{energy:1980},sleepDetails:{bed:'23:00',wake:'07:00',awake:30},meals:[{id:'meal-a',base:{protein:null}}]};
  const backup={format:'easy-pro-device-backup',version:1,values:{
    [health]:JSON.stringify({[HE]:{profile:{goal:'maintain'},records:{[day]:row,[removed]:row},library:{favorites:[{name:'测试'}]}},[YU]:{records:{[day]:row}}}),
    [`${health}:day:${HE}:${removed}`]:'null',
    'easy-pro-health-drafts-v1':JSON.stringify({manual:[[JSON.stringify([HE,day]),{water:'950'}],[JSON.stringify([YU,day]),{water:'555'}]]}),
    'gym-map-sync-queue-v1':'{"pending":"private"}',
    'session-token':'credentials',
  }};
  const original=structuredClone(backup);
  const converted=legacyManualHealthRows({backup,profileId:HE,owner});
  assert.deepEqual(converted.map(entry=>entry.item_id),[`manual:day:${HE}:${day}`,`manual:day:${HE}:${removed}`,`manual:library:${HE}`,`manual:profile:${HE}`]);
  assert.deepEqual(converted[0].payload,{profileId:HE,part:'day',day,value:row});
  assert.equal(converted[1].payload.value,null);
  assert.ok(converted.every(entry=>entry.kind==='health'&&!entry.deleted&&entry.payload.profileId===HE));
  assert.deepEqual(converted[2].payload.value,{favorites:[{name:'测试'}]});
  assert.deepEqual(legacyCompanionBackup({backup,profileId:HE,owner}).values,{
    [`easy-pro-account-scope:${owner}:easy-pro-health-drafts-v1`]:JSON.stringify({manual:[[JSON.stringify([HE,day]),{water:'950'}]]}),
  });
  assert.deepEqual(backup,original);
  assert.throws(()=>legacyManualHealthRows({backup:{...backup,owner},profileId:HE,owner}),/INVALID_LEGACY_BACKUP/);
});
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
test('rollback removes nothing when the live revisions cannot be verified',()=>{
  const plan=planMigration({rows,claims});
  const rollback=rollbackPlan(plan);
  assert.equal(rollback.safe,false);
  assert.deepEqual(rollback.removable,[]);
  assert.equal(rollback.blocked.length,plan.assignments.length);
  for(const row of rollback.blocked)assert.equal(row.reason,'MISSING_LOCALLY');
});
test('malformed input is refused instead of silently skipped',()=>{
  assert.throws(()=>planMigration({rows:'x',claims}),/INVALID_INPUT/);
  assert.throws(()=>planMigration({rows,claims:[{legacy_profile_id:HE}]}),/INVALID_CLAIM/);
  assert.throws(()=>planMigration({rows,claims:[...claims,{room_id:'default',legacy_profile_id:HE,owner_id:'owner-9'}]}),/DUPLICATE_CLAIM/);
  assert.throws(()=>planMigration({rows:[...rows,rows[3]],claims}),/DUPLICATE_ROW/);
  assert.throws(()=>planMigration({rows:[{kind:'weird',item_id:'x'}],claims}),/UNKNOWN_KIND/);
  assert.throws(()=>verifyMigration({source:[],migrated:[]}),/INVALID_DIGEST/);
});

// Owner decision 2026-12-10: exclusions are addressed only by unique legacy profile id.
const KEEP_HE='05cf7b5b34c9325ede1f40c407e1e9da',KEEP_YU='ccf6b60b4cd8569de4830ddf5f98c51b',DROP_HE='a8b47cb7-fb63-4200-9970-633759725a8e';
const liveRows=[
  {room_id:'default',kind:'profile',item_id:KEEP_HE,payload:{id:KEEP_HE,name:'何'},deleted:false,seq:1},
  {room_id:'default',kind:'profile',item_id:KEEP_YU,payload:{id:KEEP_YU,name:'玉'},deleted:false,seq:2},
  {room_id:'default',kind:'profile',item_id:DROP_HE,payload:{id:DROP_HE,name:'何'},deleted:false,seq:3},
  set('keep-1',KEEP_HE),set('keep-2',KEEP_YU),set('drop-1',DROP_HE),set('drop-2','self'),
];
const liveClaims=[{room_id:'default',legacy_profile_id:KEEP_HE,owner_id:'owner-he'},{room_id:'default',legacy_profile_id:KEEP_YU,owner_id:'owner-yu'}];
const liveExcluded=[
  {room_id:'default',legacy_profile_id:DROP_HE,reason:'owner confirmed not needed'},
  {room_id:'default',legacy_profile_id:'self',reason:'owner confirmed not needed'},
];
test('excluded profiles are archived with the original row preserved, never assigned',()=>{
  const plan=planMigration({rows:liveRows,claims:liveClaims,excluded:liveExcluded});
  assert.deepEqual(plan.assignments.filter(r=>r.kind==='set').map(r=>r.item_id).sort(),['keep-1','keep-2']);
  assert.deepEqual(plan.archived.filter(r=>r.kind==='set').map(r=>r.item_id).sort(),['drop-1','drop-2']);
  // One profile row plus its 11-set group, and the 19 self sets without a profile row.
  assert.equal(plan.archived.length,3);
  for(const entry of plan.archived){
    assert.ok(entry.row&&entry.row.item_id===entry.item_id,'original row must be preserved');
    assert.equal(entry.reason,'owner confirmed not needed');
  }
  assert.equal(plan.summary.archived,3);
  assert.equal(plan.assignments.length+plan.unclaimed.length+plan.global.length+plan.archived.length,liveRows.length);
});
test('both kept profiles keep their full history',()=>{
  const plan=planMigration({rows:liveRows,claims:liveClaims,excluded:liveExcluded});
  const he=plan.assignments.filter(r=>r.owner_id==='owner-he');
  const yu=plan.assignments.filter(r=>r.owner_id==='owner-yu');
  assert.deepEqual(he.map(r=>r.item_id).sort(),[KEEP_HE,'keep-1'].sort());
  assert.deepEqual(yu.map(r=>r.item_id).sort(),[KEEP_YU,'keep-2'].sort());
  for(const row of [...he,...yu])assert.ok(!row.deleted);
});
test('an exclusion may never be addressed by name',()=>{
  assert.throws(()=>planMigration({rows:liveRows,claims:liveClaims,excluded:[{legacy_profile_id:DROP_HE,reason:'x',name:'何'}]}),/NAME_BASED_EXCLUSION_FORBIDDEN/);
  assert.throws(()=>planMigration({rows:liveRows,claims:liveClaims,excluded:[{name:'何',reason:'x'}]}),/INVALID_EXCLUSION/);
  assert.throws(()=>planMigration({rows:liveRows,claims:liveClaims,excluded:[{legacy_profile_id:DROP_HE}]}),/INVALID_EXCLUSION/);
});
test('a profile that is both claimed and excluded is a contradiction',()=>{
  assert.throws(()=>planMigration({rows:liveRows,claims:liveClaims,excluded:[{room_id:'default',legacy_profile_id:KEEP_HE,reason:'x'}]}),/EXCLUDED_PROFILE_IS_CLAIMED/);
});
test('duplicate exclusions are refused',()=>{
  assert.throws(()=>planMigration({rows:liveRows,claims:liveClaims,excluded:[liveExcluded[0],liveExcluded[0]]}),/DUPLICATE_EXCLUSION/);
});
test('archiving is deterministic and leaves the source untouched',()=>{
  const first=normalizePlan(planMigration({rows:liveRows,claims:liveClaims,excluded:liveExcluded}));
  const second=normalizePlan(planMigration({rows:structuredClone(liveRows),claims:structuredClone(liveClaims),excluded:structuredClone(liveExcluded)}));
  assert.equal(stableStringify(first),stableStringify(second));
  const rollback=rollbackPlan(planMigration({rows:liveRows,claims:liveClaims,excluded:liveExcluded}));
  assert.ok(!rollback.removable.some(r=>r.item_id==='drop-1'||r.item_id==='drop-2'),'archived rows are never written, so they need no rollback');
  assert.ok(!rollback.blocked.some(r=>r.item_id==='drop-1'||r.item_id==='drop-2'),'archived rows are outside the rollback set entirely');
});

// V7.0 §7.1: rollback must never delete data produced after the migration.
test('rollback removes only rows still at the migrated revision',()=>{
  const plan=planMigration({rows:liveRows,claims:liveClaims,excluded:liveExcluded});
  for(const row of plan.assignments)row.migrated_seq=7;
  const current=plan.assignments.map(row=>({owner_id:row.owner_id,kind:row.kind,item_id:row.item_id,seq:7,payload:row.payload,deleted:row.deleted}));
  const clean=rollbackPlan(plan,{current});
  assert.equal(clean.safe,true);
  assert.equal(clean.removable.length,plan.assignments.length);
  const edited=structuredClone(current);
  edited[0].seq=9;
  const revised=rollbackPlan(plan,{current:edited});
  assert.equal(revised.safe,false);
  assert.equal(revised.blocked.length,1);
  assert.equal(revised.blocked[0].reason,'REVISED_AFTER_MIGRATION');
  assert.equal(revised.removable.length,plan.assignments.length-1);
});
test('rollback blocks payload edits, state changes and missing rows',()=>{
  const plan=planMigration({rows:liveRows,claims:liveClaims,excluded:liveExcluded});
  for(const row of plan.assignments)row.migrated_seq=7;
  const base=plan.assignments.map(row=>({owner_id:row.owner_id,kind:row.kind,item_id:row.item_id,seq:7,payload:row.payload,deleted:row.deleted}));
  const changed=structuredClone(base);changed[0].payload={...changed[0].payload,weight:999};
  assert.equal(rollbackPlan(plan,{current:changed}).blocked[0].reason,'PAYLOAD_CHANGED');
  const flipped=structuredClone(base);flipped[0].deleted=true;
  assert.equal(rollbackPlan(plan,{current:flipped}).blocked[0].reason,'STATE_CHANGED');
  assert.equal(rollbackPlan(plan,{current:base.slice(1)}).blocked[0].reason,'MISSING_LOCALLY');
});
// V7.0 §7.3: unsynced recovery must verify ownership and never blind replay.
test('pending reconciliation refuses foreign owners and reports duplicates',()=>{
  const owners=new Set([KEEP_HE,KEEP_YU]);
  const result=reconcilePending({pending:[
    {kind:'set',item_id:'a',deleted:false,payload:{id:'a',profileId:KEEP_HE,weight:20}},
    {kind:'set',item_id:'a',deleted:false,payload:{id:'a',profileId:KEEP_HE,weight:20}},
    {kind:'set',item_id:'b',deleted:false,payload:{id:'b',profileId:KEEP_HE,weight:30}},
    {kind:'set',item_id:'b',deleted:false,payload:{id:'b',profileId:KEEP_HE,weight:40}},
    {kind:'set',item_id:'c',deleted:false,payload:{id:'c',profileId:DROP_HE,weight:10}},
    {kind:'set',item_id:'d',deleted:false,payload:{id:'d',profileId:'self',weight:10}},
    {kind:'set',item_id:'e'},
    {kind:'set',item_id:'f',deleted:false,payload:[]},
  ],owners});
  assert.deepEqual(result.safe.map(op=>op.item_id).sort(),['a','b']);
  assert.equal(result.conflicts.length,1);
  assert.equal(result.conflicts[0].key,JSON.stringify(['set','b']));
  assert.deepEqual(result.rejected.map(r=>r.reason).sort(),['MALFORMED','MALFORMED','OWNER_NOT_ALLOWED','OWNER_NOT_ALLOWED']);
});
