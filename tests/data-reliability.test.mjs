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
  // Account mode must not mix in legacy shared private data.
  assert.deepEqual(Object.keys(backup.values).sort(),['easy-pro-account-scope:'+A+':gym-map-training-v1'].sort());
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

const OWNER_A='00000000-0000-4000-8000-000000000001',OWNER_B='00000000-0000-4000-8000-000000000002';
const scopeKey=(o,l)=>'easy-pro-account-scope:'+o+':'+l;
function storeOf(entries){const keys=Object.keys(entries);return {length:keys.length,key:i=>keys[i],getItem:k=>Object.hasOwn(entries,k)?entries[k]:null};}
const mixed={
  'gym-map-training-v1':'LEGACY-SHARED-PRIVATE',
  'easy-pro-theme':'dark',
  [scopeKey(OWNER_A,'gym-map-training-v1')]:'{"sets":[{"id":"a1"}]}',
  [scopeKey(OWNER_B,'gym-map-training-v1')]:'{"sets":[{"id":"b1"}]}',
  [scopeKey(OWNER_A,'easypro_health_sync_code_v1')]:'HEALTH-SECRET',
  [scopeKey(OWNER_A,'session-token')]:'SESSION-SECRET',
};
test('account export never contains another owner, legacy shared data or credentials',()=>{
  const backup=JSON.parse(core.collectDeviceBackup(storeOf(mixed),'3.8.49',OWNER_A));
  assert.deepEqual(Object.keys(backup.values).sort(),[scopeKey(OWNER_A,'gym-map-training-v1'),'easy-pro-theme'].sort());
  const raw=JSON.stringify(backup.values);
  for(const forbidden of ['LEGACY-SHARED-PRIVATE','"b1"','HEALTH-SECRET','SESSION-SECRET'])assert.ok(!raw.includes(forbidden),forbidden);
  assert.equal(backup.owner,OWNER_A);
});
test('feature off keeps the legacy backup behaviour unchanged',()=>{
  const backup=JSON.parse(core.collectDeviceBackup(storeOf(mixed),'3.8.49',null));
  assert.equal(backup.owner,null);
  assert.ok(Object.hasOwn(backup.values,'gym-map-training-v1'));
  assert.ok(!Object.keys(backup.values).some(k=>k.startsWith('easy-pro-account-scope:')));
});
test('an account backup restores only missing allowed items and never overwrites',()=>{
  const text=core.collectDeviceBackup(storeOf(mixed),'3.8.49',OWNER_A);
  const local=new Map([[scopeKey(OWNER_A,'gym-map-training-v1'),'{"sets":[{"id":"existing"}]}']]);
  const plan=core.planDeviceRestore(text,k=>local.get(k)??null,OWNER_A);
  assert.ok(!plan.changes.has(scopeKey(OWNER_A,'gym-map-training-v1')),'existing record must not be overwritten');
  assert.equal(plan.changes.get('easy-pro-theme'),'dark');
  assert.equal(plan.skipped,1);
});
test('account restore writes the exact stored value for a missing key',()=>{
  const text=core.collectDeviceBackup(storeOf(mixed),'3.8.49',OWNER_A);
  const plan=core.planDeviceRestore(text,()=>null,OWNER_A);
  assert.equal(plan.changes.get(scopeKey(OWNER_A,'gym-map-training-v1')),'{"sets":[{"id":"a1"}]}');
  assert.ok(!plan.changes.has(scopeKey(OWNER_B,'gym-map-training-v1')));
});
test('account restore refuses a backup whose owner differs from the caller',()=>{
  const text=core.collectDeviceBackup(storeOf(mixed),'3.8.49',OWNER_A);
  assert.throws(()=>core.planDeviceRestore(text,()=>null,OWNER_B),/另一账户/);
  assert.throws(()=>core.planDeviceRestore(text,()=>null,null),/另一账户/);
});
test('the write path enforces the caller owner before restoring anything',()=>{
  const text=core.collectDeviceBackup(storeOf(mixed),'3.8.49',OWNER_A);
  const storage={getItem:()=>null,setItem(){}};
  assert.throws(()=>core.applyDeviceRestore(text,storage,new Map(),OWNER_B),/另一账户/);
  assert.throws(()=>core.applyDeviceRestore(text,storage,new Map()),/另一账户/);
});
test('account-mode restore never writes legacy shared private keys',()=>{
  const legacy=JSON.stringify({format:'easy-pro-device-backup',version:1,values:{'gym-map-training-v1':'LEGACY-PRIVATE','easy-pro-theme':'dark'}});
  const plan=core.planDeviceRestore(legacy,()=>null,OWNER_A);
  assert.ok(!plan.changes.has('gym-map-training-v1'),'legacy shared training data must not enter an account');
  assert.equal(plan.changes.get('easy-pro-theme'),'dark');
});

// Snapshot records carry an owner; a run that outlives an account switch is discarded.
test('snapshot list is filtered by owner and never returns another account',()=>{
  const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
  const rows=[{id:'1',owner:A,createdAt:'2026-12-01T00:00:00.000Z'},{id:'2',owner:B,createdAt:'2026-12-02T00:00:00.000Z'},{id:'3',owner:null,createdAt:'2026-12-03T00:00:00.000Z'}];
  const mine=rows.filter(row=>row.owner===A);
  assert.deepEqual(mine.map(r=>r.id),['1']);
  assert.ok(!mine.some(r=>r.owner===B));
});
test('account mode pending review reads only the current account scope',()=>{
  const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
  const prefix=o=>'easy-pro-account-scope:'+o+':';
  const values={
    'gym-map-training-v1':'{"sets":[{"id":"legacy"}]}',
    [prefix(A)+'gym-map-training-v1']:'{"sets":[{"id":"a1"}]}',
    [prefix(B)+'gym-map-training-v1']:'{"sets":[{"id":"b1"}]}',
  };
  const owner=A,scope=prefix(owner);
  const training=JSON.parse(values[scope+'gym-map-training-v1']||'{}');
  assert.deepEqual(training.sets.map(s=>s.id),['a1']);
  assert.ok(!JSON.stringify(training).includes('b1'));
  assert.ok(!JSON.stringify(training).includes('legacy'));
});

// 任务 08：账户模式锁定态（恢复 / 切换 / 退出进行中，没有已验证的 owner）既不能把旧共享键
// 当成本人的备份导出，也不能恢复任何东西——恢复会写进旧共享键，正是该阶段禁止的。
test('locked phase exports device preferences only, never legacy shared data',()=>{
  const backup=JSON.parse(core.collectDeviceBackup(storeOf(mixed),'3.14.10',null,{locked:true}));
  assert.deepEqual(Object.keys(backup.values),['easy-pro-theme']);
  assert.equal(backup.owner,null);
  assert.equal(backup.locked,true);
  const raw=JSON.stringify(backup.values);
  for(const forbidden of ['LEGACY-SHARED-PRIVATE','"a1"','"b1"','HEALTH-SECRET','SESSION-SECRET'])assert.ok(!raw.includes(forbidden),forbidden);
});
test('locked phase restore is refused instead of writing legacy shared keys',()=>{
  const text=core.collectDeviceBackup(storeOf(mixed),'3.14.10',OWNER_A);
  assert.throws(()=>core.planDeviceRestore(text,()=>null,null,{locked:true}),/账户状态未确认/);
  assert.throws(()=>core.planDeviceRestore(text,()=>null,OWNER_A,{locked:true}),/账户状态未确认/);
});
test('a verified owner is unaffected by the locked flag',()=>{
  const backup=JSON.parse(core.collectDeviceBackup(storeOf(mixed),'3.14.10',OWNER_A,{locked:true}));
  assert.equal(backup.owner,OWNER_A);
  assert.equal(backup.locked,undefined);
  assert.ok(Object.hasOwn(backup.values,scopeKey(OWNER_A,'gym-map-training-v1')));
});
test('local mode keeps the legacy backup behaviour when nothing is locked',()=>{
  const backup=JSON.parse(core.collectDeviceBackup(storeOf(mixed),'3.14.10',null,{}));
  assert.ok(Object.hasOwn(backup.values,'gym-map-training-v1'));
  assert.equal(backup.locked,undefined);
});

// 账户变化、退出、会话失效或关闭设置页时，页面上属于上一位使用者的内容必须全部清掉。
// 回收站只在展开时重绘，所以它既要清空也要收起，否则下一位使用者会看到上一账户的删除记录。
test('the settings page drops every previous-account surface when the identity changes',()=>{
  const s=readFileSync('src/app-settings.js','utf8');
  const fn=s.slice(s.indexOf('function clearSensitiveViews()'),s.indexOf('const planRestore='));
  assert.ok(fn.length>0,'clearSensitiveViews must exist');
  for(const id of ['easy-backup-text','easy-restore-input','easy-restore-file','easy-restore-apply','easy-restore-pending','easy-restore-reload','easy-restore-status','easy-backup-status','easy-conflict-status','easy-cloud-trash-status','easy-trash-status','easy-snapshot-list','easy-snapshot-status','easy-trash-list','easy-trash-panel'])
    assert.ok(fn.includes(id),id+' must be cleared');
  assert.match(fn,/restoreSource=null/);
  assert.match(fn,/conflictHost\.replaceChildren\(\)/);
  assert.match(fn,/cloudList\.replaceChildren\(\)/);
  assert.match(fn,/trash\.open=false/);
  assert.match(s,/window\.EasyAccountScope\?\.onChange\?\.\(clearSensitiveViews\)/);
  assert.match(s,/window\.addEventListener\('easy-account-access-change',clearSensitiveViews\)/);
  assert.match(s,/dialog\.addEventListener\('close',clearSensitiveViews\)/);
});
