import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const scope={window:{}};
vm.runInNewContext(readFileSync(new URL('../src/recovery-engine.js',import.meta.url),'utf8'),scope);
const engine=scope.window.EasyRecoveryEngine;
const now=Date.UTC(2026,11,9,12,0,0);
const set=(extra={})=>({
  id:'set-1',profileId:'fixture-a',movementId:'preset:bench-press',equipmentId:'eq-10',
  movementName:'平板杠铃卧推',day:'2026-12-09',recordedAt:new Date(now-3600000).toISOString(),
  setType:'work',rir:0,reps:10,...extra
});

test('known movements separate primary and synergist stimulus',()=>{
  const r=engine.calculateRecovery([set()],[],now,{});
  assert.equal(r.summary.mappedSetCount,1);
  assert.ok(r.muscles.chest.recovery<r.muscles.triceps.recovery);
  assert.equal(r.muscles.chest.lastWorkout.movementName,'平板杠铃卧推');
});
test('warm-up and provisional sets are excluded',()=>{
  const r=engine.calculateRecovery([set({setType:'warmup'}),set({id:'set-2',note:'重量待补'})],[],now,{});
  assert.equal(r.summary.mappedSetCount,0);
  assert.equal(r.muscles.chest.recovery,null);
});
test('unknown custom movements are not guessed from their names',()=>{
  const r=engine.calculateRecovery([set({movementId:'custom:unknown',movementName:'卧推'})],[],now,{});
  assert.equal(r.muscles.chest.recovery,null);
  assert.equal(r.summary.unmappedSetCount,1);
});
test('estimated recovery rises as time passes',()=>{
  const workout=set();
  const a=engine.calculateRecovery([workout],[],now,{}).muscles.chest.recovery;
  const b=engine.calculateRecovery([workout],[],now+24*3600000,{}).muscles.chest.recovery;
  assert.ok(b>a);
});
test('subjective soreness adds load and reset only changes the estimate',()=>{
  const workout=set();
  const base=engine.calculateRecovery([workout],[],now,{}).muscles.chest.recovery;
  const sore=engine.calculateRecovery([workout],[{muscleId:'chest',type:'sore',timestamp:now-1800000}],now,{}).muscles.chest.recovery;
  const reset=engine.calculateRecovery([workout],[{muscleId:'chest',type:'reset',timestamp:now-1800000}],now,{}).muscles.chest.recovery;
  assert.ok(sore<base);
  assert.equal(reset,100);
});
test('date-only legacy records are not assigned invented clock times',()=>{
  const r=engine.calculateRecovery([set({recordedAt:null})],[],now,{});
  assert.equal(r.summary.dateOnlyCount,1);
  assert.equal(r.muscles.chest.lastWorkout.precision,'day');
  assert.equal(r.muscles.chest.lastWorkout.timestamp,now);
});
test('a corrected training date is estimated at day precision, not at the entry time',()=>{
  const r=engine.calculateRecovery([set({id:'corrected',day:'2026-12-07',recordedAt:new Date(now).toISOString()})],[],now,{});
  assert.equal(r.summary.dateOnlyCount,1);
  assert.equal(r.muscles.chest.lastWorkout.precision,'day');
  assert.equal(r.muscles.chest.lastWorkout.day,'2026-12-07');
});
test('equipment labels marked provisional are not mapped',()=>{
  const map=engine.equipmentMuscleMap([{id:'eq-test',primaryMuscles:['胸大肌','肱三头肌（暂定）']}]);
  assert.deepEqual(Array.from(map['equipment:eq-test'].primary),['chest']);
});
test('no workout evidence stays unknown even if a calibration exists',()=>{
  const r=engine.calculateRecovery([],[{muscleId:'chest',type:'reset',timestamp:now-1000}],now,{});
  assert.equal(r.muscles.chest.recovery,null);
  assert.equal(r.muscles.chest.status,'unknown');
});
test('duplicate record IDs are counted only once',()=>{
  const r=engine.calculateRecovery([set(),set()],[],now,{});
  assert.equal(r.summary.mappedSetCount,1);
});

test('stimulus history groups accepted sets by date, action and role',()=>{
  const r=engine.calculateRecovery([set(),set(),set({id:'set-2'}),set({id:'warm',setType:'warmup'}),set({id:'pending',note:'重量待补'}),set({id:'old',day:'2026-12-08',recordedAt:new Date(now-86400000).toISOString()})],[{muscleId:'chest',type:'reset',timestamp:now-1000}],now,{});
  const rows=JSON.parse(JSON.stringify(r.muscles.chest.stimulusHistory));
  assert.deepEqual(rows,[{day:'2026-12-09',movementName:'平板杠铃卧推',role:'主要刺激',effectiveSets:2},{day:'2026-12-08',movementName:'平板杠铃卧推',role:'主要刺激',effectiveSets:1}]);
  assert.equal(r.muscles.triceps.stimulusHistory[0].role,'协同刺激');
  assert.equal(r.muscles.triceps.stimulusHistory[0].effectiveSets,2);
  assert.equal(rows.reduce((n,row)=>n+row.effectiveSets,0),r.muscles.chest.evidenceCount);
  assert.equal(r.muscles.quadriceps.stimulusHistory.length,0);
});
test('stimulus history derives only from the supplied workout snapshot',()=>{
  const a=engine.calculateRecovery([set()],[],now,{});
  const b=engine.calculateRecovery([set({id:'other',profileId:'fixture-b',movementId:'preset:leg-press',movementName:'倒蹬'})],[],now,{});
  assert.equal(a.muscles.chest.stimulusHistory.length,1);
  assert.equal(b.muscles.chest.stimulusHistory.length,0);
  assert.equal(b.muscles.quadriceps.stimulusHistory[0].movementName,'倒蹬');
});
test('the recovery estimate is a whole-hour countdown that only exists for outstanding muscles',()=>{
  const fresh=engine.calculateRecovery([set()],[],now,{}).muscles.chest;
  assert.ok(Number.isInteger(fresh.hoursTo85)&&fresh.hoursTo85>0,'a just-trained muscle still needs whole hours');
  assert.equal(fresh.status==='ready',fresh.hoursTo85===0,'the countdown exists exactly while the muscle is not ready');
  const recovered=engine.calculateRecovery([set()],[],now+6*3600000,{}).muscles.chest;
  assert.equal(recovered.hoursTo85,0);
  const unknown=engine.calculateRecovery([],[],now,{}).muscles.chest;
  assert.equal(unknown.hoursTo85,null,'no evidence means no estimate at all');
});
