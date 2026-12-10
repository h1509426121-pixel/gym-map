import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyStorageKeys,createAccountScopedStorage,preserveLegacySnapshot} from '../src/account/storage-scope.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const scope={window:{}};vm.runInNewContext(readFileSync('src/record-core.js','utf8'),scope);
const registry=scope.window.GymRecordCore.storageRegistry;
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
function fixture(){
  const m=new Map();
  return {m,storage:{get length(){return m.size;},key:i=>[...m.keys()][i]??null,getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
}
test('device preferences stay global; every other registry key is account data',()=>{
  const {account,device}=classifyStorageKeys(registry);
  assert.deepEqual(device,[registry.theme,registry.delight,registry.haptic].sort());
  for(const key of [registry.training,registry.measurements,registry.health,registry.selectedTrainee,registry.syncQueue,registry.syncSeq,registry.syncConnected,registry.trainingDrafts,registry.measureDrafts,registry.healthDrafts,registry.convenience,registry.measureMetric])
    assert.ok(account.includes(key),key);
  assert.ok(!account.includes(registry.theme));
  for(const key of registry.backupKeys)assert.ok(account.includes(key)||device.includes(key),key);
});
test('two owners never see each other business data and legacy data is untouched',()=>{
  const f=fixture();
  f.storage.setItem(registry.training,'{"legacy":true}');
  const a=createAccountScopedStorage({owner:A,storage:f.storage,registry});
  const b=createAccountScopedStorage({owner:B,storage:f.storage,registry});
  a.write(registry.training,{sets:[{id:'a1'}]});
  b.write(registry.training,{sets:[{id:'b1'}]});
  assert.deepEqual(a.read(registry.training),{sets:[{id:'a1'}]});
  assert.deepEqual(b.read(registry.training),{sets:[{id:'b1'}]});
  assert.equal(f.storage.getItem(registry.training),'{"legacy":true}');
  assert.notEqual(a.key(registry.training),b.key(registry.training));
});
test('device keys and unknown keys are refused; frozen scope refuses every access',()=>{
  const f=fixture();
  const a=createAccountScopedStorage({owner:A,storage:f.storage,registry});
  assert.throws(()=>a.write(registry.theme,'dark'),/DEVICE_SCOPED_KEY/);
  assert.throws(()=>a.write('gym-map-training-v2',{}),/UNKNOWN_KEY/);
  assert.throws(()=>a.read(''),/INVALID_KEY/);
  assert.throws(()=>createAccountScopedStorage({owner:'not-a-uuid',storage:f.storage,registry}),/INVALID_OWNER/);
  a.write(registry.convenience,{x:1});
  a.freeze();
  assert.equal(a.active,false);
  for(const call of [()=>a.read(registry.convenience),()=>a.write(registry.convenience,{}),()=>a.remove(registry.convenience),()=>a.key(registry.convenience)])
    assert.throws(call,/SCOPE_FROZEN/);
});
test('health cloud and recovery-model prefixes are account data',()=>{
  const f=fixture();
  const a=createAccountScopedStorage({owner:A,storage:f.storage,registry});
  a.write('easypro_health_sync_code_v1','x');
  a.write('easy-recovery-model:person-1','female');
  assert.equal(a.read('easypro_health_sync_code_v1'),'x');
  assert.equal(a.read('easy-recovery-model:person-1'),'female');
  assert.ok(!f.m.has('easypro_health_sync_code_v1'));
});
test('unreadable stored value fails closed instead of returning a partial object',()=>{
  const f=fixture();
  const a=createAccountScopedStorage({owner:A,storage:f.storage,registry});
  f.storage.setItem(a.key(registry.training),'{not json');
  assert.throws(()=>a.read(registry.training),/VALUE_UNREADABLE/);
  assert.equal(a.read(registry.syncQueue),null);
});
test('legacy snapshot is immutable and never exposed through an account scope',()=>{
  const f=fixture();
  f.storage.setItem(registry.training,'{"sets":[]}');
  f.storage.setItem(registry.theme,'dark');
  f.storage.setItem('unrelated-key','keep');
  const first=preserveLegacySnapshot({storage:f.storage,registry,now:()=>'2026-12-10T00:00:00.000Z'});
  assert.equal(first.created,true);
  assert.deepEqual(first.keys,[registry.theme,registry.training].sort());
  const stored=JSON.parse(f.storage.getItem('easy-pro-legacy-snapshot-v1'));
  assert.equal(stored.createdAt,'2026-12-10T00:00:00.000Z');
  assert.equal(stored.values[registry.training],'{"sets":[]}');
  const again=preserveLegacySnapshot({storage:f.storage,registry});
  assert.equal(again.created,false);
  assert.equal(JSON.parse(f.storage.getItem('easy-pro-legacy-snapshot-v1')).createdAt,'2026-12-10T00:00:00.000Z');
  const a=createAccountScopedStorage({owner:A,storage:f.storage,registry});
  assert.throws(()=>a.read('easy-pro-legacy-snapshot-v1'),/UNKNOWN_KEY/);
  assert.equal(f.storage.getItem('unrelated-key'),'keep');
});
