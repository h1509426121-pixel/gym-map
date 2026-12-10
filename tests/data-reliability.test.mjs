import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const scope={window:{}};vm.runInNewContext(readFileSync('src/record-core.js','utf8'),scope);
const core=scope.window.GymRecordCore,reg=core.storageRegistry;


// Account-scoped backup must never export another owner, credentials or unknown keys.
test('account backup exports only the verified owner and never credentials',()=>{
  const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
  const entries={
    'gym-map-training-v1':'{}',
    ['easy-pro-account-scope:'+A+':gym-map-training-v1']:'{"a":1}',
    ['easy-pro-account-scope:'+B+':gym-map-training-v1']:'{"b":1}',
    ['easy-pro-account-scope:'+A+':easypro_health_sync_code_v1']:'SECRET-VALUE',
    ['easy-pro-account-scope:'+A+':session-token']:'TOKEN-VALUE',
    ['easy-pro-account-scope:'+A+':not-a-registry-key']:'UNKNOWN',
  };
  const keys=Object.keys(entries);
  const storage={length:keys.length,key:i=>keys[i],getItem:k=>entries[k]??null};
  const backup=JSON.parse(core.collectDeviceBackup(storage,'3.8.49',A));
  assert.deepEqual(Object.keys(backup.values).sort(),['easy-pro-account-scope:'+A+':gym-map-training-v1','gym-map-training-v1'].sort());
  assert.equal(backup.owner,A);
  assert.ok(!JSON.stringify(backup.values).includes('SECRET-VALUE'));
  assert.ok(!JSON.stringify(backup.values).includes('TOKEN-VALUE'));
  assert.ok(!JSON.stringify(backup.values).includes('UNKNOWN'));
  assert.ok(!Object.keys(backup.values).some(k=>k.includes(B)));
});
test('no owner means no account-scoped data is exported at all',()=>{
  const A='00000000-0000-4000-8000-000000000001';
  const entries={['easy-pro-account-scope:'+A+':gym-map-training-v1']:'{"a":1}'};
  const keys=Object.keys(entries);
  const storage={length:keys.length,key:i=>keys[i],getItem:k=>entries[k]??null};
  const backup=JSON.parse(core.collectDeviceBackup(storage,'3.8.49',null));
  assert.deepEqual(Object.keys(backup.values),[]);
  assert.equal(backup.owner,null);
});
test('restore refuses a backup that belongs to another owner',()=>{
  const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
  const text=JSON.stringify({format:'easy-pro-device-backup',version:1,owner:B,values:{
    ['easy-pro-account-scope:'+B+':gym-map-training-v1']:'{"b":1}',
  }});
  assert.throws(()=>core.planDeviceRestore(text,()=>null,A),/另一账户/);
  assert.throws(()=>core.planDeviceRestore(text,()=>null,null),/另一账户/);
});
test('restore refuses account-scoped keys with an unknown or credential logical name',()=>{
  const A='00000000-0000-4000-8000-000000000001';
  for(const logical of ['not-a-registry-key','session-token','easypro_health_sync_code_v1']){
    const text=JSON.stringify({format:'easy-pro-device-backup',version:1,owner:A,values:{
      ['easy-pro-account-scope:'+A+':'+logical]:'{}',
    }});
    assert.throws(()=>core.planDeviceRestore(text,()=>null,A),/格式有误/,logical);
  }
});
test('a malformed owner segment is refused instead of being read as data',()=>{
  const text=JSON.stringify({format:'easy-pro-device-backup',version:1,values:{
    'easy-pro-account-scope:not-a-uuid:gym-map-training-v1':'{}',
  }});
  assert.throws(()=>core.planDeviceRestore(text,()=>null,'00000000-0000-4000-8000-000000000001'),/格式有误|另一账户/);
});
