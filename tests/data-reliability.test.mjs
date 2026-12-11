import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const scope={window:{}};vm.runInNewContext(readFileSync('src/record-core.js','utf8'),scope);
const core=scope.window.GymRecordCore,reg=core.storageRegistry;
const enc=encodeURIComponent;
const backupText=values=>JSON.stringify({format:'easy-pro-device-backup',version:1,values});
const storageOf=entries=>{const keys=Object.keys(entries);return {length:keys.length,key:i=>keys[i]??null,getItem:k=>Object.prototype.hasOwnProperty.call(entries,k)?entries[k]:null};};
const healthKey=(kind,id,date)=>reg.health+':'+kind+':'+enc(id)+(date?':'+date:'');

// A device backup is a portable copy, never a credential export.
test('device backup exports only registry keys and never the health sync credential',()=>{
  const entries=Object.fromEntries(reg.backupKeys.map(k=>[k,'{}']));
  for(const k of ['easypro_health_sync_code_v1','easypro_health_owner_v1','easypro_health_cloud_cache_v1','easypro_health_mode_v1'])entries[k]='FIXTURE-NOT-A-REAL-CREDENTIAL';
  const exported=Object.keys(JSON.parse(core.collectDeviceBackup(storageOf(entries),'3.8.49')).values).sort();
  assert.deepEqual(exported,[...reg.backupKeys].sort());
  assert.deepEqual(exported.filter(k=>k.startsWith('easypro_health')),[]);
  assert.ok(!JSON.stringify(exported).includes('FIXTURE-NOT-A-REAL-CREDENTIAL'));
});

// Restore is device-only: cloud sequence, connection, selection and queued writes stay out.
test('restore never imports cloud sequence, connection, selection, records or queued writes',()=>{
  const p=core.planDeviceRestore(backupText({
    [reg.syncSeq]:'999',
    [reg.syncConnected]:'1',
    [reg.selectedTrainee]:'other-person',
    [reg.training]:JSON.stringify({sets:[{id:'set-1',profileId:'a',day:'2026-01-01'}]}),
    [reg.syncQueue]:JSON.stringify({x:{kind:'set',item_id:'set-1',deleted:false,payload:{}}}),
    [reg.measurements]:JSON.stringify([{profileId:'a',day:'2026-01-01',weight:70}]),
    [reg.measurementsMigrated]:'1',
    [reg.measurementsLegacyBackup]:'[]',
  }),()=>null);
  assert.deepEqual([...p.changes.keys()],[]);
  assert.equal(p.training,1);
  assert.equal(p.pending,1);
  assert.equal(p.healthCount,0);
  assert.equal(p.settingsCount,0);
});

test('restore rejects prototype-pollution identities in health keys',()=>{
  const p=core.planDeviceRestore(backupText({
    [healthKey('profile','__proto__')]:JSON.stringify({goal:'cut'}),
    [healthKey('profile','constructor')]:JSON.stringify({goal:'cut'}),
    [healthKey('profile','prototype')]:JSON.stringify({goal:'cut'}),
    [healthKey('day','__proto__','2026-01-01')]:JSON.stringify({values:{energy:1}}),
  }),()=>null);
  assert.deepEqual([...p.changes.keys()],[]);
  assert.equal(p.healthCount,0);
});

// A malformed queue must stop the review, never silently drop unsent writes.
test('pending review refuses malformed queue shapes instead of dropping unsent writes',()=>{
  assert.throws(()=>core.pendingBackupEntries({_syncOutbox:{}},[1,2]),/待同步数据格式异常/);
  assert.throws(()=>core.pendingBackupEntries({_syncOutbox:{k:null}},{}),/待同步操作格式异常/);
  assert.throws(()=>core.pendingBackupEntries({_syncOutbox:{k:[1]}},{}),/待同步操作格式异常/);
  // A well-formed legacy-queue operation is still reported when there is no durable outbox.
  assert.deepEqual(JSON.parse(JSON.stringify(core.pendingBackupEntries(null,{k:{kind:'set',item_id:'x',deleted:true}}))),[{source:'legacy-queue',key:'k',kind:'set',item_id:'x',deleted:true,payload:null}]);
  assert.equal(core.pendingBackupEntries(null,{}).length,0);
});

test('draft rows tolerate malformed persisted entries without throwing',()=>{
  const rows=core.readDraftRows([null,{},['k'],['k',null],['k',{mode:'total'}],'x',[1,{mode:'total'}],['__proto__',{mode:'total'}]]);
  assert.deepEqual([...rows.keys()],['k','__proto__']);
  assert.deepEqual(rows.get('k'),{mode:'total'});
  assert.equal(core.readDraftRows(null).size,0);
  assert.equal(core.readDraftRows('not-an-array').size,0);
});

test('restore refuses to write when a local health key changed after the preview',()=>{
  const key=healthKey('day','a','2026-01-01');
  const text=backupText({[key]:JSON.stringify({values:{energy:1}})});
  const map=new Map(),storage={getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  const plan=core.planDeviceRestore(text,storage.getItem);
  assert.deepEqual([...plan.changes.keys()],[key]);
  map.set(key,'{"values":{"energy":999}}');
  assert.throws(()=>core.applyDeviceRestore(text,storage,plan.changes),/本机数据已变化/);
  assert.equal(map.get(key),'{"values":{"energy":999}}');
  assert.equal(map.size,1);
});

test('legacy health blob migrates to per-item keys, modern identity wins and existing keys are skipped',()=>{
  const legacy=core.planDeviceRestore(backupText({[reg.health]:JSON.stringify({
    p1:{profile:{goal:'cut'},library:{favorites:[]},records:{'2026-01-01':{values:{energy:100}},'2026-01-02':{values:{energy:200}}}},
    p2:{records:{'2026-01-03':{values:{energy:300}}}},
  })}),()=>null);
  assert.deepEqual([...legacy.changes.keys()].sort(),[
    healthKey('day','p1','2026-01-01'),healthKey('day','p1','2026-01-02'),
    healthKey('day','p2','2026-01-03'),healthKey('library','p1'),healthKey('profile','p1'),
  ].sort());
  assert.equal(legacy.healthCount,5);
  assert.equal(legacy.skipped,0);

  const modernKey=healthKey('day','p1','2026-01-01');
  const both=core.planDeviceRestore(backupText({
    [reg.health]:JSON.stringify({p1:{records:{'2026-01-01':{values:{energy:1}}}}}),
    [modernKey]:JSON.stringify({values:{energy:2}}),
  }),()=>null);
  assert.deepEqual([...both.changes.keys()],[modernKey]);
  assert.deepEqual(JSON.parse(both.changes.get(modernKey)),{values:{energy:2}});

  const existing=core.planDeviceRestore(backupText({[modernKey]:JSON.stringify({values:{energy:2}})}),
    k=>k===modernKey?'{"values":{"energy":9}}':null);
  assert.deepEqual([...existing.changes.keys()],[]);
  assert.equal(existing.skipped,1);
  assert.equal(existing.healthCount,0);
});
