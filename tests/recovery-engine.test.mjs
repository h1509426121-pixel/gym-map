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
