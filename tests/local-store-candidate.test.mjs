// Run after installing Dexie and fake-indexeddb in an isolated test environment:
// node --test tests/local-store-candidate.test.mjs
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import {webcrypto} from 'node:crypto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createLocalStore} from '../src/local-store-candidate.mjs';
globalThis.crypto??=webcrypto;
globalThis.CustomEvent??=class CustomEvent extends Event {};
const store=()=>createLocalStore(Dexie,{name:'ep-test-'+crypto.randomUUID()});
const edit=(expectedLocalRev,payload={reps:12})=>({kind:'set',id:'s1',day:'2026-12-08',payload,expectedLocalRev});
test('save and outbox persist together; isolated accounts; stale tab rejected',async()=>{
 const s=store();try{
  await s.mutate('a',edit(0));
  await assert.rejects(s.mutate('a',edit(0)));
  assert.equal((await s.pending('a')).length,1);
  assert.equal((await s.list('b','set')).length,0);
  s.db.close();
  await s.db.open();
  assert.equal((await s.get('a','set','s1')).payload.reps,12);
  assert.equal((await s.pending('a')).length,1);
 }finally{await s.db.delete();}
});
test('successive edits are ordered; ack and retry preserve latest local value',async()=>{
 const s=store();try{
  await s.mutate('a',edit(0));
  await s.mutate('a',edit(1,{reps:10}));
  const [first]=await s.pending('a');
  assert.equal((await s.pending('a')).length,1);
  await s.ack('a',first.opId,1);
  const [next]=await s.pending('a');
  assert.equal(next.baseServerRev,1);
  assert.equal(next.payload.reps,10);
  await s.defer('a',next.opId,100);
  assert.equal((await s.pending('a',100,100)).length,0);
  assert.equal((await s.pending('a',100,301000))[0].opId,next.opId);
  await s.ack('a',next.opId,2);
  assert.equal((await s.get('a','set','s1')).payload.reps,10);
  assert.equal((await s.pending('a')).length,0);
 }finally{await s.db.delete();}
});
test('remote conflict retains local record and blocks sending; cursor is atomic',async()=>{
 const s=store();try{
  await s.mutate('a',edit(0));
  await s.applyRemote('a',{nextCursor:'1',changes:[{kind:'set',id:'s1',serverRev:1,payload:{reps:8}}]});
  assert.equal((await s.get('a','set','s1')).payload.reps,12);
  assert.equal((await s.db.conflicts.get(['a','set','s1'])).remote.payload.reps,8);
  assert.equal((await s.pending('a')).length,0);
  await assert.rejects(s.applyRemote('a',{expectedCursor:'1',nextCursor:'2',changes:[{kind:'set',id:'s2',serverRev:2,payload:{}},{kind:'set',id:'bad',serverRev:-1}]}));
  assert.equal(await s.get('a','set','s2'),undefined);
  assert.equal((await s.db.meta.get(['a','cursor'])).value,'1');
 }finally{await s.db.delete();}
});
test('legacy staging preserves original raw queue and prevents accidental mutation',async()=>{
 const s=store();try{
  const raw={'gym-map-training-v1':'{"sets":[]}','gym-map-sync-queue-v1':'{"pending":true}'};
  await s.stageLegacy('a',raw,[{kind:'set',id:'s1',payload:{reps:12}}]);
  assert.deepEqual((await s.db.legacy.get(['a','schema1'])).values,raw);
  await assert.rejects(s.mutate('a',edit(1)));
  await assert.rejects(s.stageLegacy('a',raw,[]));
  assert.equal((await s.pending('a')).length,0);
 }finally{await s.db.delete();}
});
test('remote tombstone cannot resurrect via older pull',async()=>{
 const s=store();try{
  await s.applyRemote('a',{nextCursor:'1',changes:[{kind:'set',id:'s1',serverRev:3,deleted:true}]});
  await s.applyRemote('a',{expectedCursor:'1',nextCursor:'2',changes:[{kind:'set',id:'s1',serverRev:2,payload:{reps:12}}]});
  assert.equal((await s.list('a','set')).length,0);
  assert.equal((await s.get('a','set','s1')).deleted,true);
 }finally{await s.db.delete();}
});
