import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const scope={window:{}};
vm.runInNewContext(readFileSync('src/record-core.js','utf8'),scope);
const select=(manual,device=[],owner='a',localDate=date=>date.toISOString().slice(0,10))=>
  scope.window.GymRecordCore.latestBodyMetrics(manual,device,owner,localDate);
const yesterday={profileId:'a',day:'2026-12-10',weight:70,bodyFat:18,skeletalMuscle:30,waist:80};
const today={profileId:'a',day:'2026-12-11',weight:70.5};
const other={profileId:'b',day:'2026-12-11',weight:90,bodyFat:30};

test('partial rows keep independent latest valid values and source dates',()=>{
  const latest=select([today,yesterday]);
  assert.equal(latest.weight.value,70.5);
  assert.equal(latest.weight.day,today.day);
  assert.equal(latest.weight.source,'manual');
  assert.equal(latest.bodyFat.value,18);
  assert.equal(latest.bodyFat.day,yesterday.day);
  assert.equal(latest.skeletalMuscle.value,30);
  assert.equal(latest.skeletalMuscle.day,yesterday.day);
  assert.equal(latest.waist.value,80);
  assert.equal(latest.chest,undefined);
});

test('another trainee and an absent profile cannot contribute measurements',()=>{
  const rows=[yesterday,today,other];
  assert.equal(select(rows).bodyFat.value,18);
  assert.equal(select(rows,[],'b').weight.value,90);
  assert.equal(Object.keys(select(rows,[],'missing')).length,0);
  assert.equal(Object.keys(select(rows,[{measuredAt:today.day,weight:71}],'')).length,0);
});

test('device and manual values retain their own provenance and newest valid values',()=>{
  const device=[
    {measuredAt:'2026-12-09T08:00:00Z',weight:69,bodyFatPct:17.5,muscleMass:52,fatMass:12},
    {measuredAt:'2026-12-11T09:00:00Z',weight:72,bodyFatPct:null},
    {measuredAt:'2026-12-11T08:00:00Z',weight:71,bodyFatPct:19},
  ];
  const latest=select([yesterday],device);
  assert.equal(latest.weight.source,'device');
  assert.equal(latest.weight.value,72);
  assert.equal(latest.weight.measuredAt,device[1].measuredAt);
  assert.equal(latest.bodyFat.value,19);
  assert.equal(latest.bodyFat.measuredAt,device[2].measuredAt);
  assert.equal(latest.skeletalMuscle.source,'manual');
  assert.equal(latest.muscleMass.value,52);
  assert.equal(latest.fatMass.day,'2026-12-09');
});

test('device day attribution follows the recorded timestamp, not the viewer timezone',()=>{
  const device=[{measuredAt:'2026-12-10T21:00:00Z',weight:69.4,bodyFatPct:19}];
  const shanghai=select([today],device,'a',date=>new Date(date.getTime()+8*3600000).toISOString().slice(0,10));
  const utc=select([today],device,'a',date=>date.toISOString().slice(0,10));
  // The same measurement must resolve identically on devices in different timezones.
  assert.deepEqual(shanghai,utc);
  // The manual record of the later day still wins over the earlier device day.
  assert.equal(shanghai.weight.source,'manual');
  assert.equal(shanghai.weight.value,70.5);
  assert.equal(shanghai.bodyFat.day,'2026-12-10');
  assert.equal(select([], [{measuredAt:today.day,weight:71}],'a',()=> '2026-12-12').weight.day,today.day);
});

test('device provenance reaches the overview hit',()=>{
  const device=[{measuredAt:'2026-12-11T09:00:00Z',weight:72,source:'xiaomi_scale',device:'scale-abc'}];
  const latest=select([],device);
  assert.equal(latest.weight.deviceSource,'xiaomi_scale');
  assert.equal(latest.weight.deviceId,'scale-abc');
  assert.equal(select([],[{measuredAt:'2026-12-11T09:00:00Z',weight:72}]).weight.deviceSource,null);
});

test('invalid values and dates do not hide an older valid record or produce a zero',()=>{
  const rows=[
    {profileId:'a',day:'2026-12-11',weight:null,bodyFat:'',chest:' ',waist:false,hips:-2,skeletalMuscle:0},
    {profileId:'a',day:'2026-12-32',weight:60},
    {profileId:'a',day:'2026-12-10',weight:'70.2',bodyFat:'abc'},
  ];
  const device=[{measuredAt:'2026-02-30T08:00:00Z',weight:50},{measuredAt:'nonsense',weight:50}];
  const latest=select(rows,device);
  assert.deepEqual(Object.keys(latest),['weight']);
  assert.equal(latest.weight.value,70.2);
  assert.equal(latest.weight.day,'2026-12-10');
});
