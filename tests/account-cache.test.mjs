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
test('quota failures do not report a saved mutation; lockless mode still serializes',async()=>{
 const f=fixture();const storage={...f.storage,setItem(){throw Error('quota');}};
 const A=createAccountCache({...f,storage,owner:a,transport:offline});
 await assert.rejects(A.stage(item()),/quota/);assert.equal((await A.inspect()).pending,0);
 assert.throws(()=>createAccountCache({owner:a,transport:offline}),/SAFE_STORAGE_UNAVAILABLE/);
 const L=createAccountCache({owner:a,storage:f.storage,transport:offline,locks:null});
 const order=[];
 await Promise.all([L.stage(item('one')).then(()=>order.push('one')),L.stage(item('two')).then(()=>order.push('two'))]);
 assert.deepEqual(order,['one','two']);
 assert.equal((await L.inspect()).pending,2);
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
test('retry after reload distinguishes the acknowledged journal version from a later edit',async()=>{
 const f=fixture();let remote={...item('same',62),seq:9};
 const transport=async(owner,method,args)=>{
  if(method==='easy_v2_pull')return {owner_id:owner,server_seq:remote.seq,has_more:false,items:[remote]};
  const op=args.p_ops[0];
  assert.equal(Object.hasOwn(op,'journal_version'),false);
  remote={...item('same',op.payload.weight),seq:remote.seq+1};
  return {owner_id:owner,applied:[{kind:'set',item_id:'same',seq:remote.seq}]};
 };
 let A=createAccountCache({...f,owner:a,transport});
 await A.stage(item('same',41),'journal-1');
 await A.push();
 A.invalidate();A=createAccountCache({...f,owner:a,transport});
 remote={...item('same',72),seq:11};
 await A.pull();
 assert.equal((await A.stage(item('same',41),'journal-1')).alreadyAcknowledged,true);
 assert.equal((await A.inspect()).items[0].payload.weight,72);
 await A.stage(item('same',75),'journal-2');
 assert.deepEqual(await A.acknowledgements(),{'set:same':{version:'journal-1',seq:10}});
 assert.equal(Object.values((await A.read()).pending)[0].journal_version,'journal-2');
});
test('canceling a never-attempted create leaves a durable local acknowledgement without sending a delete',async()=>{
 const f=fixture(), A=createAccountCache({...f,owner:a,transport:offline});
 await A.stage(item(),'create');
 await A.stage({...item(),deleted:true},'delete');
 assert.deepEqual(await A.acknowledgements(),{'set:same':{version:'delete',seq:0}});
 assert.equal((await A.inspect()).pending,0);
 assert.equal((await A.stage({...item(),deleted:true},'delete')).alreadyAcknowledged,true);
});
test('a connection failure while verifying the pinned identity is not a revoked session',async()=>{
 const network=Object.assign(new Error('offline'),{status:503});
 const auth={getSession:async()=>({data:{session:{user:{id:a},access_token:'test'}}}),getUser:async()=>({error:network})};
 const transport=createPinnedAccountTransport({url:'https://example.test',publishableKey:'public',auth,fetcher:async()=>assert.fail('unexpected request')});
 await assert.rejects(transport(a,'easy_v2_pull',{}),error=>error===network);
 auth.getUser=async()=>({error:{status:401}});
  await assert.rejects(transport(a,'easy_v2_pull',{}),/SESSION_REQUIRED/);
});
test('a stale manual day deletion retains its original revision and both versions after reload',async()=>{
 const f=fixture(),id='manual:day:he:2026-12-10';
 const payload={profileId:'he',part:'day',day:'2026-12-10',value:{values:{water:525,carb:0}}};
 const cloud={kind:'health',item_id:id,deleted:false,payload,seq:7};
 const transport=async(owner,method,args)=>{
  if(method==='easy_v2_pull')return {owner_id:owner,server_seq:7,has_more:false,items:[cloud]};
  assert.deepEqual(args.p_ops,[{kind:'health',item_id:id,deleted:false,payload:{...payload,value:null},expected_seq:4}]);
  throw Object.assign(Error('SYNC_CONFLICT'),{code:'SYNC_CONFLICT'});
 };
 let cache=createAccountCache({...f,owner:a,transport});
 await cache.pull();
 await cache.stage({...cloud,payload:{...payload,value:null}},'delete-1',{baseSeq:4,lineage:'edit-1'});
 await assert.rejects(cache.push(),/SYNC_CONFLICT/);
 cache.invalidate();cache=createAccountCache({...f,owner:a,transport});
 const {rows,pending}=await cache.read();
 assert.deepEqual(Object.values(rows),[cloud]);
 assert.equal(Object.values(pending)[0].payload.value,null);
 assert.equal(Object.values(pending)[0].expected_seq,4);
});
test('an acknowledgement preserves the sent manual-health lineage separately from a later pull',async()=>{
 const f=fixture(),id='manual:profile:he';
 const item={kind:'health',item_id:id,deleted:false,payload:{profileId:'he',part:'profile',value:{height:180}}};
 const transport=async(owner,method,args)=>{
  if(method==='easy_v2_push'){
   assert.deepEqual(args.p_ops,[{...item,expected_seq:0}]);
   return {owner_id:owner,applied:[{kind:'health',item_id:id,seq:1}]};
  }
  return {owner_id:owner,server_seq:2,has_more:false,items:[{...item,seq:2,payload:{...item.payload,value:{height:181}}}]};
 };
 const cache=createAccountCache({...f,owner:a,transport});
 await cache.stage(item,'local-1',{baseSeq:0,lineage:'first-local-edit'});
 await cache.push();
 await cache.pull();
 assert.deepEqual(await cache.acknowledgements(),{[`health:${id}`]:{version:'local-1',seq:1,lineage:'first-local-edit'}});
 assert.equal(Object.values((await cache.read()).rows)[0].seq,2);
});

// ---- Lossless automatic handling and cache recovery -------------------------
const conflictOnce=remote=>{
  let first=true;
  return async(owner,method,args)=>{
    if(method==='easy_v2_pull')return {owner_id:owner,server_seq:remote.seq,has_more:false,items:[remote]};
    if(first){first=false;throw Object.assign(new Error('SYNC_CONFLICT'),{code:'SYNC_CONFLICT'});}
    return {owner_id:owner,applied:args.p_ops.map(op=>({kind:op.kind,item_id:op.item_id,seq:remote.seq+1}))};
  };
};
test('a three-way merge of disjoint fields is applied without raising a conflict',async()=>{
  const f=fixture();
  const base={id:'set-1',weight:30,reps:10,updatedAt:'base'};
  const remote={kind:'set',item_id:'set-1',deleted:false,payload:{...base,reps:12,updatedAt:'other'},seq:2};
  const cache=createAccountCache({...f,owner:a,transport:conflictOnce(remote)});
  f.storage.setItem('easy-pro-account-v2:'+a,JSON.stringify({schema:1,owner_id:a,cursor:0,rows:{'["set","set-1"]':{kind:'set',item_id:'set-1',deleted:false,payload:base,seq:1}},pending:{}}));
  await cache.stage({kind:'set',item_id:'set-1',deleted:false,payload:{...base,weight:31,updatedAt:'local'}});
  await cache.pull();
  await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const {raised,merged}=await cache.conflictReconcile();
  assert.deepEqual(raised,[]);
  assert.equal(merged.length,1);
  assert.equal(merged[0].payload.weight,31);
  assert.equal(merged[0].payload.reps,12);
  assert.equal(merged[0].payload.updatedAt,'local');
  assert.equal((await cache.conflictList()).length,0);
  const state=await cache.read();
  assert.equal(state.pending['["set","set-1"]'].expected_seq,2);
});
test('overlapping changes are never merged automatically',async()=>{
  const f=fixture();
  const base={id:'set-1',weight:30,reps:10,updatedAt:'base'};
  const remote={kind:'set',item_id:'set-1',deleted:false,payload:{...base,weight:40,updatedAt:'other'},seq:2};
  const cache=createAccountCache({...f,owner:a,transport:conflictOnce(remote)});
  f.storage.setItem('easy-pro-account-v2:'+a,JSON.stringify({schema:1,owner_id:a,cursor:0,rows:{'["set","set-1"]':{kind:'set',item_id:'set-1',deleted:false,payload:base,seq:1}},pending:{}}));
  await cache.stage({kind:'set',item_id:'set-1',deleted:false,payload:{...base,weight:31,updatedAt:'local'}});
  await cache.pull();
  await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  const {raised,merged}=await cache.conflictReconcile();
  assert.equal(merged.length,0);
  assert.equal(raised.length,1);
  assert.equal(raised[0].reason,'CONCURRENT_UPDATE');
});
test('a resolved conflict can no longer be staged under its original key',async()=>{
  const f=fixture();
  const remote={kind:'set',item_id:'set-1',deleted:true,payload:{},seq:2};
  const cache=createAccountCache({...f,owner:a,transport:conflictOnce(remote)});
  await cache.stage({kind:'set',item_id:'set-1',deleted:false,payload:{id:'set-1',weight:31}});
  await cache.pull();
  await assert.rejects(cache.push(),/SYNC_CONFLICT/);
  await cache.conflictRaiseAll();
  const [raised]=await cache.conflictList();
  await cache.conflictResolve(raised.id,'keep_both');
  const again=await cache.stage({kind:'set',item_id:'set-1',deleted:false,payload:{id:'set-1',weight:31}});
  assert.equal(again.conflictResolved,'keep_both');
  assert.equal((await cache.pendingKeys()).length,1);
});
test('an unreadable cache can be rebuilt without discarding the damaged material',async()=>{
  const f=fixture();
  f.storage.setItem('easy-pro-account-v2:'+a,'{"schema":1,"owner_id":"'+a+'","cursor":"broken"');
  const cache=createAccountCache({...f,owner:a,transport:offline});
  await assert.rejects(cache.inspect(),/CACHE_UNREADABLE/);
  const result=await cache.rebuild();
  assert.equal(result.rebuilt,true);
  assert.ok(result.preserved);
  assert.deepEqual((await cache.inspect()).items,[]);
});

// ---- Reading an account that is larger than one page -------------------------
const rows=(count,from=1)=>Array.from({length:count},(_,i)=>({kind:'set',item_id:'set-'+(from+i),deleted:false,payload:{id:'set-'+(from+i),weight:20+i},seq:from+i}));
test('an account larger than one page is read completely',async()=>{
  const f=fixture();const all=rows(170);
  const transport=async(owner,method,args)=>{
    assert.equal(method,'easy_v2_pull');
    const page=all.filter(r=>r.seq>args.p_since).slice(0,args.p_limit);
    // The deployed contract reports the highest sequence of the delivered page.
    return {owner_id:owner,server_seq:page.length?page[page.length-1].seq:args.p_since,has_more:all.some(r=>r.seq>args.p_since&&!page.includes(r)),items:page};
  };
  const cache=createAccountCache({...f,owner:a,transport});
  const result=await cache.pull();
  assert.equal(result.items.length,170);
  assert.equal(result.cursor,170);
  assert.equal(result.rejected,0);
  assert.equal(result.undelivered,0);
});
test('a server that reports a global sequence still delivers every row',async()=>{
  const f=fixture();const all=rows(170);const max=170;
  const transport=async(owner,method,args)=>{
    const page=all.filter(r=>r.seq>args.p_since).slice(0,args.p_limit);
    return {owner_id:owner,server_seq:max,has_more:page.length===args.p_limit,items:page};
  };
  const cache=createAccountCache({...f,owner:a,transport});
  const result=await cache.pull();
  assert.equal(result.items.length,170);
  assert.equal(result.cursor,170);
  // The cursor never moves past a row this device did not receive.
  assert.equal((await cache.read()).cursor,170);
});
test('one unreadable row cannot hide the page it arrived on',async()=>{
  const f=fixture();
  const good=rows(3);
  const bad={kind:'set',item_id:'set-bad',deleted:false,payload:{id:'set-bad',owner_id:a},seq:4};
  const transport=async(owner)=>({owner_id:owner,server_seq:4,has_more:false,items:[...good,bad]});
  const cache=createAccountCache({...f,owner:a,transport});
  const result=await cache.pull();
  assert.equal(result.items.length,3);
  assert.equal(result.rejected,1);
  assert.equal(result.cursor,4);
  const state=JSON.parse(f.storage.getItem('easy-pro-account-v2:'+a));
  assert.equal(state.rejected.length,1);
  assert.equal(state.rejected[0].reason,'INVALID_PAYLOAD');
  assert.equal(state.rejected[0].row.item_id,'set-bad');
});
test('a delivered page is persisted before the next request',async()=>{
  const f=fixture();let calls=0;
  const transport=async(owner,method,args)=>{
    if(++calls===1)return {owner_id:owner,server_seq:100,has_more:true,items:rows(100)};
    throw Object.assign(new Error('offline'),{code:'SYNC_FAILED'});
  };
  const cache=createAccountCache({...f,owner:a,transport});
  await assert.rejects(cache.pull(),/offline/);
  const state=JSON.parse(f.storage.getItem('easy-pro-account-v2:'+a));
  assert.equal(Object.keys(state.rows).length,100);
  assert.equal(state.cursor,100);
});
test('a cache that consumed rows but holds none re-reads the account',async()=>{
  const f=fixture();
  f.storage.setItem('easy-pro-account-v2:'+a,JSON.stringify({schema:1,owner_id:a,cursor:170,rows:{},pending:{}}));
  const seen=[];const all=rows(170);
  const transport=async(owner,method,args)=>{
    seen.push(args.p_since);
    const page=all.filter(r=>r.seq>args.p_since).slice(0,args.p_limit);
    return {owner_id:owner,server_seq:page.length?page[page.length-1].seq:args.p_since,has_more:all.some(r=>r.seq>args.p_since&&!page.includes(r)),items:page};
  };
  const cache=createAccountCache({...f,owner:a,transport});
  const result=await cache.pull();
  assert.equal(seen[0],0);
  assert.equal(result.items.length,170);
});
test('a server that withholds rows without paging never advances the cursor',async()=>{
  const f=fixture();
  const transport=async(owner)=>({owner_id:owner,server_seq:50,has_more:false,items:rows(10)});
  const cache=createAccountCache({...f,owner:a,transport});
  const result=await cache.pull();
  assert.equal(result.items.length,10);
  assert.equal(result.cursor,10);
  assert.equal(result.undelivered,40);
});
