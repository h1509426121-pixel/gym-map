import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountCache,createPinnedAccountTransport} from '../src/account/account-cache.mjs';
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
function fixture(){
 const m=new Map(), storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 let tail=Promise.resolve();const locks={request:(_k,_o,fn)=>{const p=tail.then(fn);tail=p.catch(()=>{});return p;}};
 return {m,storage,locks};
}
const item=(id='same',n=30)=>({kind:'set',item_id:id,deleted:false,payload:{id,weight:n}});
const offline=async()=>{throw Error('offline');};
test('owner caches isolate identical IDs and never read legacy data',async()=>{
 const f=fixture();f.storage.setItem('gym-map-training-v1','legacy');
 const A=createAccountCache({...f,owner:a,transport:offline}),B=createAccountCache({...f,owner:b,transport:offline});
 await A.stage(item());await B.stage(item('same',50));
 assert.equal((await A.inspect()).items[0].payload.weight,30);
 assert.equal((await B.inspect()).items[0].payload.weight,50);
 assert.equal(f.storage.getItem('gym-map-training-v1'),'legacy');
 await assert.rejects(A.clearForLogout(),/UNSYNCED_CHANGES/);
 A.invalidate();await assert.rejects(A.inspect(),/SESSION_CHANGED/);
});
test('persisted queue survives reload and conflict without changing expected revision',async()=>{
 const f=fixture();let seen;
 const remote={...item('same',40),seq:2};
 const transport=async(owner,method,args)=>{
  if(method==='easy_v2_pull')return {owner_id:owner,server_seq:2,has_more:false,items:[remote]};
  seen=args.p_ops[0];throw Error('SYNC_CONFLICT');
 };
 let A=createAccountCache({...f,owner:a,transport});
 await A.stage(item());A.invalidate();A=createAccountCache({...f,owner:a,transport});
 assert.equal((await A.pull()).items[0].payload.weight,30);
 await assert.rejects(A.push(),/SYNC_CONFLICT/);assert.equal(seen.expected_seq,0);
 assert.equal((await A.inspect()).pending,1);
});
test('push acknowledgment preserves pull cursor; logout removes only own cache',async()=>{
 const f=fixture();const transport=async(owner,method,args)=>method==='easy_v2_push'?{owner_id:owner,applied:args.p_ops.map(o=>({kind:o.kind,item_id:o.item_id,seq:8}))}:{owner_id:owner,server_seq:0,has_more:false,items:[]};
 const A=createAccountCache({...f,owner:a,transport}),B=createAccountCache({...f,owner:b,transport});
 await A.stage(item());await B.stage(item('same',60));const r=await A.push();
 assert.equal(r.cursor,0);assert.equal(r.pending,0);
 await A.clearForLogout();await assert.rejects(A.inspect(),/SESSION_CHANGED/);
 assert.equal((await B.inspect()).pending,1);assert.equal(f.m.size,1);
});
test('foreign response and invalidated in-flight pull cannot populate cache',async()=>{
 const f=fixture();let complete,start;
 const started=new Promise(r=>start=r);
 const A=createAccountCache({...f,owner:a,transport:()=>{start();return new Promise(r=>complete=r);}});
 const p=A.pull();await started;A.invalidate();complete({owner_id:a,server_seq:1,has_more:false,items:[{...item(),seq:1}]});
 await assert.rejects(p,/SESSION_CHANGED/);assert.equal(f.m.size,0);
 const B=createAccountCache({...f,owner:b,transport:async()=>({owner_id:a,server_seq:0,has_more:false,items:[]})});
 await assert.rejects(B.pull(),/INVALID_PULL/);assert.equal(f.m.size,0);
});
test('quota failures do not report a saved mutation; unsafe lockless mode rejects',async()=>{
 const f=fixture();const storage={...f.storage,setItem(){throw Error('quota');}};
 const A=createAccountCache({...f,storage,owner:a,transport:offline});
 await assert.rejects(A.stage(item()),/quota/);assert.equal((await A.inspect()).pending,0);
 assert.throws(()=>createAccountCache({owner:a,storage,transport:offline,locks:null}),/SAFE_STORAGE_UNAVAILABLE/);
});
test('transport uses captured bearer token, not a later SDK session',async()=>{
 let fetched=false,session={user:{id:a},access_token:'token-a'};
 const auth={getSession:async()=>({data:{session}}),getUser:async token=>{assert.equal(token,'token-a');session={user:{id:b},access_token:'token-b'};return {data:{user:{id:a}}};}};
 const transport=createPinnedAccountTransport({url:'https://example.test',publishableKey:'public',auth,fetcher:async(_url,req)=>{fetched=true;assert.equal(req.headers.Authorization,'Bearer token-a');return {ok:true,json:async()=>({owner_id:a})};}});
 await transport(a,'easy_v2_pull',{});assert.equal(fetched,true);
 await assert.rejects(transport(a,'easy_v2_push',{}),/SESSION_CHANGED/);
});

test('lost push acknowledgment cannot cancel or rewrite a possibly committed create',async()=>{
 const f=fixture();let committed,attempts=0;
 const transport=async(owner,method,args)=>{
  assert.equal(method,'easy_v2_push');
  const op=args.p_ops[0];assert.equal(Object.hasOwn(op,'attempted'),false);
  if(++attempts===1){committed=op;throw Error('response lost');}
  assert.deepEqual(op,committed);
  return {owner_id:owner,applied:[{kind:op.kind,item_id:op.item_id,seq:1}]};
 };
 let A=createAccountCache({...f,owner:a,transport});
 await A.stage(item());
 await assert.rejects(A.push(),/response lost/);
 A.invalidate();A=createAccountCache({...f,owner:a,transport});
 await assert.rejects(A.stage({...item(),deleted:true}),/SYNC_PENDING_RETRY/);
 await assert.rejects(A.stage(item('same',60)),/SYNC_PENDING_RETRY/);
 assert.equal((await A.inspect()).pending,1);
 await A.push();assert.equal((await A.inspect()).pending,0);
 await A.stage({...item(),deleted:true});assert.equal((await A.inspect()).pending,1);
});
test('cannot dispatch if delivery uncertainty was not persisted',async()=>{
 const f=fixture();let failWrites=false,sent=0;
 const storage={...f.storage,setItem(k,v){if(failWrites)throw Error('quota');f.storage.setItem(k,v);}};
 const A=createAccountCache({...f,storage,owner:a,transport:async()=>{sent++;throw Error('unexpected');}});
 await A.stage(item());failWrites=true;
 await assert.rejects(A.push(),/quota/);
 assert.equal(sent,0);assert.equal((await A.inspect()).pending,1);
});
