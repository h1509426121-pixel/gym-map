import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAccountCache} from '../src/account/account-cache.mjs';

// 冲突必须有用户能走完的出口：界面不能给出一个做不到的选项，
// 而做得到的选项（保留本机 / 保留云端）必须真的能把队列结清。

const A='00000000-0000-4000-8000-000000000001';
function fixture(){
  const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
  let tail=Promise.resolve();const locks={request:(_k,_o,fn)=>{const p=tail.then(fn);tail=p.catch(()=>{});return p;}};
  return {m,storage,locks};
}
const conflictTransport=remote=>async(owner,method,args)=>{
  if(method==='easy_v2_pull')return {owner_id:owner,server_seq:remote.seq,has_more:false,items:[remote]};
  throw Object.assign(new Error('SYNC_CONFLICT'),{code:'SYNC_CONFLICT'});
};

async function raiseNatural(){
  const f=fixture();
  const remote={kind:'activity',item_id:'body:p1:2026-12-12',deleted:false,payload:{entryType:'body',weight:70},seq:2};
  const cache=createAccountCache({...f,owner:A,transport:conflictTransport(remote)});
  await cache.stage({kind:'activity',item_id:'body:p1:2026-12-12',deleted:false,payload:{entryType:'body',weight:72}});
  await cache.pull();
  await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const raised=await cache.conflictRaiseAll();
  assert.equal(raised.length,1);
  return {cache,id:raised[0].id};
}

async function raiseDelete(){
  const f=fixture();
  const remote={kind:'set',item_id:'set-1',deleted:false,payload:{id:'set-1',weight:40},seq:2};
  const cache=createAccountCache({...f,owner:A,transport:conflictTransport(remote)});
  await cache.pull();
  await cache.stage({kind:'set',item_id:'set-1',deleted:true,payload:{}},undefined,{baseSeq:1,lineage:'L1'});
  await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const raised=await cache.conflictRaiseAll();
  assert.equal(raised.length,1);
  return {cache,id:raised[0].id};
}

test('a natural-key conflict has a real exit: keep_server settles the queue',async()=>{
  const {cache,id}=await raiseNatural();
  const resolved=await cache.conflictResolve(id,'keep_server');
  assert.equal(resolved.conflict.status,'resolved');
  assert.equal((await cache.pendingKeys()).length,0,'云端版本保留，本机待同步版本放弃，队列结清');
});

test('a natural-key conflict has a real exit: keep_local re-queues on the current server revision',async()=>{
  const {cache,id}=await raiseNatural();
  const resolved=await cache.conflictResolve(id,'keep_local');
  assert.equal(resolved.conflict.status,'resolved');
  const state=await cache.read();
  const op=Object.values(state.pending)[0];
  assert.equal(op.conflicted,undefined,'不再暂停，按当前服务器修订重新入队');
  assert.equal(op.expected_seq,2);
});

test('a delete-vs-update conflict has a real exit: keep_server settles the queue',async()=>{
  const {cache,id}=await raiseDelete();
  const resolved=await cache.conflictResolve(id,'keep_server');
  assert.equal(resolved.conflict.status,'resolved');
  assert.equal((await cache.pendingKeys()).length,0);
});

test('keep_both on these conflicts archives both versions and never drops the local one',async()=>{
  const {cache,id}=await raiseNatural();
  const resolved=await cache.conflictResolve(id,'keep_both');
  assert.equal(resolved.conflict.resolution.archived,true);
  assert.equal((await cache.pendingKeys()).length,1,'本机版本留在队列里，不静默丢弃');
});

test('the interface only offers choices the cache can complete',()=>{
  const s=readFileSync('src/app-settings.js','utf8');
  assert.match(s,/const natural=summary\.kind==='activity'&&\['body:','plan:'\]\.some\(prefix=>itemId\.startsWith\(prefix\)\);/);
  // 只有本机这条是删除时「保留双方」才做不到；云端已删除而本机是修改时，缓存能另存为新记录。
  assert.match(s,/const localDelete=Boolean\(detail\.local\?\.deleted\),serverDelete=Boolean\(detail\.server\?\.deleted\);/);
  assert.match(s,/const keepBothSafe=!\['health','measurement'\]\.includes\(summary\.kind\)&&!natural&&!localDelete;/);
  // 云端已删除、本机是修改：「保留本机」必然被缓存拒绝，界面不能给出一个做不到的按钮。
  assert.match(s,/const keepLocalBlocked=serverDelete&&!localDelete;/);
  assert.match(s,/同一自然键的两版不能并存/);
  assert.match(s,/本机这条是删除，不能另存为新记录/);
  assert.match(s,/云端这条记录已被删除，不能把已删除的记录改回来/);
  assert.match(s,/if\(\(choice==='keep_both'&&!keepBothSafe\)\|\|\(choice==='keep_local'&&keepLocalBlocked\)\)\{button\.disabled=true;/);
  assert.match(s,/保留本机或保留云端/,'说明里给出真正可用的两个出口');
  assert.match(s,/conflictErrorText\(error\)/,'冲突码不直接显示给用户');
});
