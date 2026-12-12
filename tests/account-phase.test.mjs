import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createAccountCache} from '../src/account/account-cache.mjs';

const OWNER='00000000-0000-4000-8000-000000000001';
const OTHER='00000000-0000-4000-8000-000000000002';

function loadScope({search='',optIn=null}={}){
  const store=new Map();
  if(optIn!==null)store.set('easy-pro-account-opt-in',optIn);
  const context={
    window:{},location:{search},
    localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},
    URLSearchParams,
  };
  context.window.localStorage=context.localStorage;
  context.window.location=context.location;
  vm.runInNewContext(readFileSync('src/account-scope.js','utf8'),context);
  return context.window.EasyAccountScope;
}

test('accounts are on by default and the app starts locked until the session resolves',()=>{
  const scope=loadScope();
  assert.equal(scope.enabled,true);
  assert.equal(scope.phase,'locked');
  assert.equal(scope.locked,true);
  assert.equal(scope.account,false);
  // A locked phase must never expose an owner namespace, and must never reach the legacy shared
  // keys either: reads see nothing and writes land in a quarantine namespace.
  assert.equal(scope.key('gym-map-training-v1'),'easy-pro-account-scope:locked:gym-map-training-v1');
});

test('an explicit opt-out keeps the historical local behaviour',()=>{
  const scope=loadScope({optIn:'0'});
  assert.equal(scope.enabled,false);
  assert.equal(scope.phase,'local');
  assert.equal(scope.locked,false);
  assert.equal(scope.key('gym-map-training-v1'),'gym-map-training-v1');
});

test('the legacy query switches still win over the stored preference',()=>{
  assert.equal(loadScope({search:'?epaccount=0',optIn:'1'}).enabled,false);
  assert.equal(loadScope({search:'?epaccount=1',optIn:'0'}).enabled,true);
});

test('an account phase requires a verified owner and scopes business keys only',()=>{
  const scope=loadScope();
  assert.throws(()=>scope.setPhase('account'),/已验证/);
  scope.setOwner(OWNER);
  scope.setPhase('account');
  assert.equal(scope.account,true);
  assert.equal(scope.key('gym-map-training-v1'),'easy-pro-account-scope:'+OWNER+':gym-map-training-v1');
  // Device preferences stay global for every phase.
  assert.equal(scope.key('easy-pro-theme'),'easy-pro-theme');
});

test('leaving the account phase clears the owner and invalidates in-flight work',()=>{
  const scope=loadScope();
  scope.setOwner(OWNER);scope.setPhase('account');
  const started=scope.epoch;
  scope.setPhase('local');
  assert.equal(scope.owner,null);
  assert.equal(scope.account,false);
  assert.equal(scope.key('gym-map-training-v1'),'gym-map-training-v1');
  assert.equal(scope.stale(started),true);
  assert.throws(()=>scope.setPhase('unknown'),/无效/);
});

test('an unverified transition keeps private data locked',()=>{
  const scope=loadScope();
  scope.setOwner(OWNER);scope.setPhase('account');
  scope.setPhase('locked');
  assert.equal(scope.locked,true);
  assert.equal(scope.owner,null);
  assert.equal(scope.account,false);
});

// 身份确认期间（冷启动、切换、离线无法验证）读不到档案 ≠ 没有训练人：任何页面都不能把它说成空态。
test('a pending identity never reads as an empty person or empty training',()=>{
  const recovery=readFileSync('src/recovery-ui.js','utf8');
  const picker=readFileSync('src/journal/profile-picker.js','utf8');
  const journal=readFileSync('src/journal.js','utf8');
  const execution=readFileSync('src/journal/daily-execution.js','utf8');
  // 恢复页：摘要按真实状态说明，说明区不再重复一句「请先选择训练人」。
  assert.match(recovery,/function emptySummary\(\)/);
  assert.match(recovery,/easy-recovery-summary'\)\.textContent=!state\.snapshot\s*\?\s*emptySummary\(\)/);
  assert.doesNotMatch(recovery,/请先选择训练人。恢复估算只读取当前训练人的记录。/);
  assert.match(recovery,/scope\?\.locked/);
  // 训练页与人员坞：确认中、无法确认、存储读不出、确实没有档案各说各的。
  assert.match(execution,/const verifying=accountPending\(\)/);
  assert.match(picker,/accountPending\(\)\?'正在确认账户数据…':null/);
  assert.match(picker,/accountPending\(\) \? '正在确认账户数据…' : '请添加训练人'/);
  // 恢复页要能区分「本机记录读不出来」和「没有训练人」。
  assert.match(journal,/hasMap:!venueId\(\),storageReadable/);
});

function cacheFixture(transport){
  const m=new Map();
  const storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
  let tail=Promise.resolve();
  const locks={request:(_k,_o,fn)=>{const p=tail.then(fn);tail=p.catch(()=>{});return p;}};
  return {m,storage,locks,transport};
}

const tombstone=(id,seq,payload={})=>({kind:'set',item_id:id,deleted:true,payload,seq});

test('the cross-device recycle bin lists tombstones of this owner only',async()=>{
  const f=cacheFixture(async()=>{throw Error('offline');});
  const A=createAccountCache({...f,owner:OWNER});
  const pull=async(owner,method)=>method==='easy_v2_pull'
    ?{owner_id:owner,server_seq:2,has_more:false,items:[tombstone('gone',1),{kind:'set',item_id:'live',deleted:false,payload:{id:'live'},seq:2}]}
    :{owner_id:owner,server_seq:0,has_more:false,items:[]};
  const B=createAccountCache({...cacheFixture(pull),owner:OWNER});
  await B.pull();
  const rows=await B.tombstones();
  assert.deepEqual(rows.map(r=>r.item_id),['gone']);
  await A.stage({kind:'set',item_id:'local',deleted:false,payload:{id:'local'}});
  assert.deepEqual((await A.tombstones()).map(r=>r.item_id),[]);
});

test('restoring a cloud record creates a new id and never revives the tombstone',async()=>{
  const pull=async(owner,method)=>method==='easy_v2_pull'
    ?{owner_id:owner,server_seq:1,has_more:false,items:[tombstone('gone',1,{id:'gone',weight:80})]}
    :{owner_id:owner,server_seq:0,has_more:false,items:[]};
  const f=cacheFixture(pull);
  const A=createAccountCache({...f,owner:OWNER});
  await A.pull();
  const result=await A.restoreTombstone('set','gone',{id:'gone',weight:80});
  assert.match(result.restored_item_id,/^restored:/);
  assert.notEqual(result.restored_item_id,'gone');
  const pending=await A.pendingKeys();
  assert.equal(pending.length,1);
  const state=await A.read();
  const restored=Object.values(state.pending)[0];
  assert.equal(restored.item_id,result.restored_item_id);
  assert.equal(restored.payload.id,result.restored_item_id);
  // The original tombstone is untouched.
  assert.equal(state.rows[JSON.stringify(['set','gone'])].deleted,true);
  await assert.rejects(A.restoreTombstone('set','missing',{id:'missing'}),/UNKNOWN_DELETE/);
  await assert.rejects(A.restoreTombstone('set','gone',null),/INVALID_PAYLOAD/);
  // A natural key identifies the record itself, so it can never be copied under another id.
  await assert.rejects(A.restoreTombstone('activity','body:2026-01-01',{profileId:'p'}),/RESTORE_UNSUPPORTED/);
  await assert.rejects(A.restoreTombstone('profile','gone',{id:'gone'}),/RESTORE_UNSUPPORTED/);
});

test('a delete keeps the last live content so the same device can restore it',async()=>{
  let seq=1;
  const transport=async(owner,method,args)=>{
    if(method==='easy_v2_pull')return {owner_id:owner,server_seq:seq,has_more:false,items:[{kind:'set',item_id:'s1',deleted:false,payload:{id:'s1',weight:60},seq}]};
    if(method==='easy_v2_push'){seq++;return {owner_id:owner,applied:args.p_ops.map(o=>({kind:o.kind,item_id:o.item_id,seq}))};}
    throw Error('offline');
  };
  const A=createAccountCache({...cacheFixture(transport),owner:OWNER});
  await A.pull();
  await A.stage({kind:'set',item_id:'s1',deleted:true});
  await A.push();
  const rows=await A.tombstones();
  assert.equal(rows.length,1);
  assert.equal(rows[0].restorable,true);
  assert.equal(rows[0].payload.weight,60);
  const result=await A.restoreTombstone('set','s1',rows[0].payload);
  assert.match(result.restored_item_id,/^restored:/);
});

test('permanent deletion needs the server and reports an unsupported purge honestly',async()=>{
  const pull=async(owner,method)=>method==='easy_v2_pull'
    ?{owner_id:owner,server_seq:1,has_more:false,items:[tombstone('gone',1)]}
    :{owner_id:owner,server_seq:0,has_more:false,items:[]};
  const unsupported=createAccountCache({...cacheFixture(async(owner,method)=>{
    if(method==='easy_v2_purge')throw Object.assign(new Error('SYNC_FAILED'),{code:'SYNC_FAILED'});
    return pull(owner,method);
  }),owner:OWNER});
  await unsupported.pull();
  await assert.rejects(unsupported.purge('set','gone'),/PURGE_UNSUPPORTED/);
  // The tombstone must survive an unsupported purge.
  assert.equal((await unsupported.tombstones()).length,1);

  let purged=null;
  const working=createAccountCache({...cacheFixture(async(owner,method,args)=>{
    if(method==='easy_v2_purge'){purged=args;return {owner_id:owner};}
    return pull(owner,method);
  }),owner:OWNER});
  await working.pull();
  await working.purge('set','gone');
  assert.deepEqual(purged,{p_kind:'set',p_item_id:'gone'});
  assert.equal((await working.tombstones()).length,0);
  await assert.rejects(working.purge('set','gone'),/UNKNOWN_DELETE/);
});
