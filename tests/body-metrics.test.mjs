// Body metric selection is pure: each metric keeps its own latest valid value, date and source.
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const scope={window:{}};vm.runInNewContext(readFileSync('src/record-core.js','utf8'),scope);
const core=scope.window.GymRecordCore;

const yesterday={profileId:'a',day:'2026-12-10',weight:70,bodyFat:18,skeletalMuscle:30};
const today={profileId:'a',day:'2026-12-11',weight:70.5};
const other={profileId:'b',day:'2026-12-11',weight:90,bodyFat:30};

test('a new weight never hides an older body-fat or muscle reading',()=>{
  const latest=core.latestBodyMetrics([yesterday,today],[],'a');
  assert.equal(latest.weight.value,70.5);
  assert.equal(latest.weight.day,'2026-12-11');
  assert.equal(latest.weight.source,'manual');
  assert.equal(latest.bodyFat.value,18);
  assert.equal(latest.bodyFat.day,'2026-12-10');
  assert.equal(latest.skeletalMuscle.value,30);
  assert.equal(latest.skeletalMuscle.day,'2026-12-10');
});

test('an unrecorded metric stays absent instead of becoming a false zero',()=>{
  const latest=core.latestBodyMetrics([{profileId:'a',day:'2026-12-11',weight:70}],[],'a');
  assert.equal(latest.bodyFat,undefined);
  assert.equal(latest.skeletalMuscle,undefined);
  assert.equal(latest.chest,undefined);
});

test('trainees never see each other',()=>{
  const latest=core.latestBodyMetrics([yesterday,today,other],[],'a');
  assert.equal(latest.weight.value,70.5);
  assert.equal(core.latestBodyMetrics([yesterday,today,other],[],'b').weight.value,90);
  assert.equal(Object.keys(core.latestBodyMetrics([yesterday,today,other],[],'missing')).length,0);
});

test('manual and device values keep their own date and source, newest wins',()=>{
  const device=[{measuredAt:'2026-12-09T08:00:00Z',weight:69,bodyFatPct:17.5,skeletalMuscle:29}];
  const older=core.latestBodyMetrics([yesterday],device,'a');
  assert.equal(older.weight.source,'manual');
  assert.equal(older.weight.day,'2026-12-10');
  const newerDevice=core.latestBodyMetrics([yesterday],[{measuredAt:'2026-12-11T08:00:00Z',weight:71,bodyFatPct:19}],'a');
  assert.equal(newerDevice.weight.source,'device');
  assert.equal(newerDevice.weight.value,71);
  assert.equal(newerDevice.bodyFat.value,19);
  assert.equal(newerDevice.skeletalMuscle.source,'manual','a metric the device does not carry keeps the manual reading');
});

test('a manual entry on the same day wins without deleting device data',()=>{
  const same=core.latestBodyMetrics([{profileId:'a',day:'2026-12-11',weight:70.2}],[{measuredAt:'2026-12-11T07:00:00Z',weight:69.4}],'a');
  assert.equal(same.weight.source,'manual');
  assert.equal(same.weight.value,70.2);
});

test('invalid and out-of-scope records are ignored',()=>{
  const latest=core.latestBodyMetrics([{profileId:'a',day:'2026-12-11',weight:null,bodyFat:''},{profileId:'a',day:'bad',weight:60},{profileId:'a',day:'2026-12-10',weight:'abc'}],[{measuredAt:'nonsense',weight:50}],'a');
  assert.equal(Object.keys(latest).length,0);
});
