import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountCache} from '../src/account/account-cache.mjs';

const A='00000000-0000-4000-8000-000000000001';
const B='00000000-0000-4000-8000-000000000002';
function fixture(){
  const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
  let tail=Promise.resolve();const locks={request:(_k,_o,fn)=>{const p=tail.then(fn);tail=p.catch(()=>{});return p;}};
  return {m,storage,locks};
}
const item=(id='set-1',weight=30)=>({kind:'set',item_id:id,deleted:false,payload:{id,weight}});
const offline=async()=>{throw Error('offline');};
const conflictTransport=(remote,onPush)=>async(owner,method,args)=>{
  if(method==='easy_v2_pull')return {owner_id:owner,server_seq:remote.seq,has_more:false,items:[remote]};
  onPush?.(args.p_ops);throw Object.assign(new Error('SYNC_CONFLICT'),{code:'SYNC_CONFLICT'});
};

// Both devices edit the same record; the loser's pending op is paused and both
// versions are persisted before anything is overwritten.
test('concurrent edit raises a persisted conflict with both snapshots and pauses only that op',async()=>{
  const f=fixture(),remote={...item('set-1',40),seq:2};
  let pushed=[];
  let first=true;
  const transport=async(owner,method,args)=>{
    if(method==='easy_v2_pull')return {owner_id:owner,server_seq:2,has_more:false,items:[remote]};
    if(first){first=false;throw Object.assign(new Error('SYNC_CONFLICT'),{code:'SYNC_CONFLICT'});}
    pushed.push(...args.p_ops);
    return {owner_id:owner,applied:args.p_ops.map(o=>({kind:o.kind,item_id:o.item_id,seq:9}))};
  };
  const cache=createAccountCache({...f,owner:A,transport});
  await cache.stage(item('set-1',30));
  await cache.stage(item('other',55));
  await cache.pull();
  await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const raised=await cache.conflictRaiseAll();
  assert.equal(raised.length,1);
  const id=raised[0].id;
  assert.equal(raised[0].reason,'CONCURRENT_UPDATE');
  assert.equal(raised[0].status,'open');
  assert.equal(raised[0].stale,false);
  const detail=await cache.conflictDetail(id);
  assert.equal(detail.local.payload.weight,30);
  assert.equal(detail.server.payload.weight,40);
  assert.equal(detail.local.expected_seq,0);
  assert.equal(detail.server.seq,2);
  assert.deepEqual(await cache.conflictSnapshots(id),{local:detail.local,server:detail.server});
  const list=await cache.conflictList();
  assert.equal(list.length,1);assert.equal(list[0].hasResolution,false);
  // The non-conflicting operation still pushes; the conflicted one is skipped.
  pushed=[];
  const ok=await cache.push();
  assert.equal(pushed.length,1);assert.equal(pushed[0].item_id,'other');
  assert.equal(ok.pending,1);
});

// Reload / restart / re-login: the conflict record survives because it lives in
// the same owner-scoped cache, and no second auth or storage model is created.
test('conflict survives reload and account restart without losing snapshots',async()=>{
  const f=fixture(),remote={...item('set-1',40),seq:2};
  const transport=conflictTransport(remote);
  let cache=createAccountCache({...f,owner:A,transport});
  await cache.stage(item());await cache.pull();await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const [raised]=await cache.conflictRaiseAll();cache.invalidate();
  cache=createAccountCache({...f,owner:A,transport});
  const detail=await cache.conflictDetail(raised.id);
  assert.equal(detail.status,'open');
  assert.equal(detail.local.payload.weight,30);
  assert.equal(detail.server.payload.weight,40);
});

test('owner isolation: identical conflict ids never leak between accounts',async()=>{
  const f=fixture(),remote={...item('set-1',40),seq:2};
  const transport=conflictTransport(remote);
  const A1=createAccountCache({...f,owner:A,transport}),B1=createAccountCache({...f,owner:B,transport});
  await A1.stage(item());await A1.pull();await assert.rejects(A1.push(),/SYNC_CONFLICT/);
  const [raised]=await A1.conflictRaiseAll();
  assert.equal((await B1.conflictList()).length,0);
  await assert.rejects(B1.conflictDetail(raised.id),/CONFLICT_NOT_FOUND/);
  const raw=JSON.parse(f.storage.getItem('easy-pro-account-v2:'+A));
  assert.equal(raw.conflicts[raised.id].owner_id,A);
  assert.equal(f.storage.getItem('easy-pro-account-v2:'+B),null);
});

test('keep_both copies local under a fresh id, keeps the server row, and resolves idempotently',async()=>{
  const f=fixture(),remote={...item('set-1',40),seq:2};
  const transport=conflictTransport(remote);
  const cache=createAccountCache({...f,owner:A,transport});
  await cache.stage(item());await cache.pull();await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const [raised]=await cache.conflictRaiseAll();
  const first=await cache.conflictResolve(raised.id,'keep_both');
  assert.equal(first.ok,true);
  assert.equal(first.conflict.status,'resolved');
  assert.equal(first.conflict.resolution.choice,'keep_both');
  assert.match(first.conflict.resolution.result_item_id,/^conflict:/);
  const pending=await cache.pendingKeys();
  assert.equal(pending.length,1);
  assert.equal(pending[0].startsWith('set:conflict:'),true);
  const again=await cache.conflictResolve(raised.id,'keep_both');
  assert.deepEqual(again.conflict.resolution,first.conflict.resolution);
  assert.equal((await cache.pendingKeys()).length,1,'idempotent resolve must not create a second copy');
  assert.equal((await cache.conflictDetail(raised.id)).server.payload.weight,40);
  assert.equal(await cache.conflictClearResolved(),1);
  assert.equal((await cache.conflictList()).length,0);
});

// A record identified by its own date has no second id to live under: the
// decision keeps both versions in the conflict record, and a later edit of the
// same day is a new revision that can be queued again.
test('natural key conflict keeps both versions readable and accepts a later revision',async()=>{
  const f=fixture();
  const row={kind:'activity',item_id:'body:p1:2026-12-11',deleted:false,payload:{profileId:'p1',day:'2026-12-11',weight:70},seq:3};
  const transport=conflictTransport(row);
  const cache=createAccountCache({...f,owner:A,transport});
  await cache.stage({kind:'activity',item_id:'body:p1:2026-12-11',deleted:false,payload:{profileId:'p1',day:'2026-12-11',weight:71}},'v1');
  await cache.pull();await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const [raised]=await cache.conflictRaiseAll();
  assert.equal(raised.reason,'NATURAL_KEY');
  const resolved=await cache.conflictResolve(raised.id,'keep_server');
  assert.equal(resolved.conflict.status,'resolved');
  assert.equal((await cache.pendingKeys()).length,0);
  // The exact version that was dropped cannot come back under the same key.
  const dropped=await cache.stage({kind:'activity',item_id:'body:p1:2026-12-11',deleted:false,payload:{profileId:'p1',day:'2026-12-11',weight:71}},'v1');
  assert.equal(dropped.conflictResolved,'keep_server');
  assert.equal((await cache.pendingKeys()).length,0);
  // A later edit is a new revision; the decided versions stay in the record.
  const next=await cache.stage({kind:'activity',item_id:'body:p1:2026-12-11',deleted:false,payload:{profileId:'p1',day:'2026-12-11',weight:72}},'v2');
  assert.equal(next.conflictResolved,undefined);
  assert.deepEqual(await cache.pendingKeys(),['activity:body:p1:2026-12-11']);
  const list=await cache.conflictList();
  assert.equal(list.length,1);
  assert.equal(list[0].archived,true);
  const kept=await cache.conflictDetail(raised.id);
  assert.equal(kept.archived,true);
  assert.equal(kept.local.payload.weight,71);
  assert.equal(kept.server.payload.weight,70);
  assert.equal(await cache.conflictClearResolved(),1);
  assert.equal((await cache.conflictList()).length,0);
});

// A manual health day is projected by its date id. After the decision, writing
// the dropped version back as a new edit must be possible, and a later mismatch
// must be raised as a new conflict instead of pausing silently.
test('a decided health day accepts the dropped version as a new edit and raises a new conflict later',async()=>{
  const f=fixture();
  const itemId='manual:day:p1:2026-12-11';
  const key=JSON.stringify(['health',itemId]);
  const row={kind:'health',item_id:itemId,deleted:false,payload:{profileId:'p1',part:'day',day:'2026-12-11',value:{values:{energy:1800}}},seq:4};
  const cache=createAccountCache({...f,owner:A,transport:conflictTransport(row)});
  await cache.stage({kind:'health',item_id:itemId,deleted:false,payload:{profileId:'p1',part:'day',day:'2026-12-11',value:{values:{energy:2000}}}},'v1');
  await cache.pull();await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const [raised]=await cache.conflictRaiseAll();
  assert.equal(raised.kind,'health');
  await cache.conflictResolve(raised.id,'keep_server');
  const staged=await cache.stage({kind:'health',item_id:itemId,deleted:false,payload:{profileId:'p1',part:'day',day:'2026-12-11',value:{values:{energy:2000}}}},'v2');
  assert.equal(staged.conflictResolved,undefined);
  assert.deepEqual(await cache.pendingKeys(),['health:'+itemId]);
  const detail=await cache.conflictDetail(raised.id);
  assert.equal(detail.archived,true);
  assert.equal(detail.local.payload.value.values.energy,2000);
  assert.equal(detail.server.payload.value.values.energy,1800);
  // Another device advances the same day again while the new edit is queued.
  const raw=JSON.parse(f.storage.getItem('easy-pro-account-v2:'+A));
  raw.rows[key].seq=5;raw.rows[key].payload={profileId:'p1',part:'day',day:'2026-12-11',value:{values:{energy:1900}}};
  f.storage.setItem('easy-pro-account-v2:'+A,JSON.stringify(raw));
  const again=await cache.conflictRaiseAll();
  assert.equal(again.length,1,'the later revision is raised, not silently paused');
  assert.equal(again[0].id,raised.id);
  assert.equal(again[0].local.payload.value.values.energy,2000);
  assert.equal(again[0].server.payload.value.values.energy,1900);
  const list=await cache.conflictList();
  assert.equal(list.length,2,'both rounds stay readable');
  assert.equal(list.filter(entry=>entry.archived).length,1);
});

test('delete vs update keeps the tombstone authoritative and refuses resurrection',async()=>{
  const f=fixture();
  const row={kind:'set',item_id:'set-1',deleted:false,payload:{id:'set-1',weight:58},seq:7};
  const transport=conflictTransport(row);
  const cache=createAccountCache({...f,owner:A,transport});
  await cache.pull();
  await cache.stage({kind:'set',item_id:'set-1',deleted:true,payload:{}},undefined,{baseSeq:5,lineage:'other-device'});
  await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const [raised]=await cache.conflictRaiseAll();
  assert.equal(raised.reason,'DELETE_VS_UPDATE');
  // keep_local is an explicit user decision against a *live* newer row: the
  // delete is re-queued at the current revision, never silently applied.
  const local=await cache.conflictResolve(raised.id,'keep_local');
  assert.equal(local.conflict.status,'resolved');
  const pending=await cache.pendingKeys();
  assert.equal(pending.length,1);
  await cache.conflictResolve(raised.id,'keep_local');
  assert.equal((await cache.pendingKeys()).length,1,'repeated resolve is idempotent');
});

test('server tombstone cannot be revived by keep_local',async()=>{
  const f=fixture();
  const remote={kind:'set',item_id:'set-1',deleted:true,payload:{},seq:3};
  // pull needs a live response, push still conflicts.
  const transport=async(owner,method,args)=>{
    if(method==='easy_v2_pull')return {owner_id:owner,server_seq:3,has_more:false,items:[remote]};
    throw Object.assign(new Error('SYNC_CONFLICT'),{code:'SYNC_CONFLICT'});
  };
  const cache=createAccountCache({...f,owner:A,transport});
  await cache.stage(item());await cache.pull();await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const [raised]=await cache.conflictRaiseAll();
  await assert.rejects(cache.conflictResolve(raised.id,'keep_local'),/CONFLICT_DELETION_REVIVAL/);
  assert.equal((await cache.conflictDetail(raised.id)).status,'open');
});

test('a local update survives a server tombstone through keep_both',async()=>{
  const f=fixture();
  const remote={kind:'set',item_id:'set-1',deleted:true,payload:{},seq:3};
  const transport=async(owner,method,args)=>{
    if(method==='easy_v2_pull')return {owner_id:owner,server_seq:3,has_more:false,items:[remote]};
    throw Object.assign(new Error('SYNC_CONFLICT'),{code:'SYNC_CONFLICT'});
  };
  const cache=createAccountCache({...f,owner:A,transport});
  await cache.stage(item('set-1',50));await cache.pull();await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const [raised]=await cache.conflictRaiseAll();
  assert.equal(raised.reason,'DELETE_VS_UPDATE');
  // 云端已删除、本机是修改：保留双方把本机版本另存为新记录，原记录保持墓碑，不复活也不静默丢弃。
  const resolved=await cache.conflictResolve(raised.id,'keep_both');
  assert.equal(resolved.conflict.status,'resolved');
  const copyId=resolved.conflict.resolution.result_item_id;
  assert.ok(copyId,'本机版本另存为新记录');
  const state=await cache.read();
  assert.equal(Object.keys(state.pending).length,1);
  const copy=Object.values(state.pending)[0];
  assert.equal(copy.item_id,copyId);
  assert.equal(copy.payload.weight,50);
  assert.equal(state.rows[JSON.stringify(['set','set-1'])].deleted,true,'原记录保持墓碑');
});

test('stale conflict blocks writes until refreshed; resolved response stays immutable',async()=>{
  const f=fixture();
  const remote={...item('set-1',40),seq:2};
  const seen=[];
  const transport=async(owner,method,args)=>{
    if(method==='easy_v2_pull')return {owner_id:owner,server_seq:2,has_more:false,items:[remote]};
    seen.push(args.p_ops);throw Object.assign(new Error('SYNC_CONFLICT'),{code:'SYNC_CONFLICT'});
  };
  const cache=createAccountCache({...f,owner:A,transport});
  await cache.stage(item());await cache.pull();await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const [raised]=await cache.conflictRaiseAll();
  // Simulate another device advancing the server row in the shared cache rows.
  const key=JSON.stringify(['set','set-1']);
  const raw=JSON.parse(f.storage.getItem('easy-pro-account-v2:'+A));
  raw.rows[key].seq=3;raw.rows[key].payload.weight=62;f.storage.setItem('easy-pro-account-v2:'+A,JSON.stringify(raw));
  assert.equal((await cache.conflictDetail(raised.id)).stale,true);
  await assert.rejects(cache.conflictResolve(raised.id,'keep_local'),/CONFLICT_STALE/);
  assert.equal((await cache.conflictRefresh(raised.id)).stale,true);
  assert.equal((await cache.conflictDetail(raised.id)).local.payload.weight,30,'stale refresh never rewrites snapshots');
});

test('retain leaves conflict open and unsupported choices are rejected',async()=>{
  const f=fixture(),remote={...item('set-1',40),seq:2};
  const cache=createAccountCache({...f,owner:A,transport:conflictTransport(remote)});
  await cache.stage(item());await cache.pull();await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const [raised]=await cache.conflictRaiseAll();
  await assert.rejects(cache.conflictResolve(raised.id,'overwrite'),/CONFLICT_UNSUPPORTED_CHOICE/);
  const kept=await cache.conflictResolve(raised.id,'retain');
  assert.equal(kept.conflict.status,'open');
  assert.equal((await cache.conflictList())[0].hasResolution,true);
});

test('lost response keeps attempted flag and conflict snapshot stays stable',async()=>{
  const f=fixture();
  let release;
  const transport=async(owner,method,args)=>{
    if(method==='easy_v2_pull')return {owner_id:owner,server_seq:0,has_more:false,items:[]};
    await new Promise(r=>release=r);
    throw Object.assign(new Error('SYNC_CONFLICT'),{code:'SYNC_CONFLICT'});
  };
  const cache=createAccountCache({...f,owner:A,transport});
  await cache.stage(item());
  const pending=cache.push();
  await new Promise(r=>setTimeout(r,0));
  release();
  await assert.rejects(pending,/SYNC_CONFLICT/);
  await assert.rejects(cache.stage(item()),/SYNC_PENDING_RETRY/);
  // No confirmed server row exists: this is an uncertain create, not a
  // two-version conflict. It keeps retrying with its exact operation.
  assert.deepEqual(await cache.conflictRaiseAll(),[]);
  assert.equal((await cache.pendingKeys()).length,1);
  const queued=JSON.parse(f.storage.getItem('easy-pro-account-v2:'+A)).pending;
  assert.equal(Object.values(queued)[0].attempted,true);
});

test('logout is blocked while a conflicted operation remains queued',async()=>{
  const f=fixture(),remote={...item('set-1',40),seq:2};
  const cache=createAccountCache({...f,owner:A,transport:conflictTransport(remote)});
  await cache.stage(item());await cache.pull();await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  await cache.conflictRaiseAll();
  await assert.rejects(cache.clearForLogout(),/UNSYNCED_CHANGES/);
  const [raised]=await cache.conflictList();
  await cache.conflictResolve(raised.id,'keep_server');
  await cache.clearForLogout();
  assert.equal(f.storage.getItem('easy-pro-account-v2:'+A),null);
});
