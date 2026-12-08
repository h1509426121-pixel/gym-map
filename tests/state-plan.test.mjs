import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const scope={window:{}};for(const f of ['src/record-core.js','src/plans.js'])vm.runInNewContext(readFileSync(f,'utf8'),scope);
const core=scope.window.GymRecordCore,plans=scope.window.GymPlans;
const row=(id,movementId,reps=12,weight=20)=>({id,movementId,reps,weight,mode:'total'});
const progress=rows=>core.trainingProgress(rows,[],false,mode=>mode==='total');
const day=(...moves)=>({moves});
test('exact matches win regardless of record order',()=>{const d=day({id:'a',altId:'b',targetSets:1},{id:'b',targetSets:1});for(const r of [[row('b','b'),row('a','a')],[row('a','a'),row('b','b')]]){const s=plans.planStatus(d,progress(r));assert.equal(s.complete,true);assert.equal(s.moves.reduce((n,x)=>n+x.done,0),2);assert.equal(s.moves.reduce((n,x)=>n+x.actual,0),2);}});
test('augmenting path finds feasible alternate allocation',()=>{const d=day({id:'a',altId:'b',targetSets:1},{id:'c',altId:'a',targetSets:1});const s=plans.planStatus(d,progress([row('a','a'),row('b','b')]));assert.equal(s.complete,true);});
test('unknown targets cannot consume sets needed by known targets; raw invalid sets preserved',()=>{const d=day({id:'a',altId:'b'},{id:'b',targetSets:2});const p=progress([row('one','b'),row('two','b'),row('invalid','b',null)]);const s=plans.planStatus(d,p);assert.equal(s.moves[0].done,0);assert.equal(s.moves[1].done,2);assert.equal(s.moves[1].actual,3);assert.equal(p.setCount,3);assert.equal(p.validSets.length,2);});
test('duplicate IDs never count twice, free days never require completion',()=>{const r=row('same','a');const s=plans.planStatus(day({id:'a',targetSets:2}),progress([r,r]));assert.equal(s.complete,false);assert.equal(s.moves[0].done,1);assert.equal(plans.planStatus({isFreeDay:true,moves:[{id:'a',targetSets:1}]},progress([r])).complete,false);});
test('navigation is derived from business state rather than DOM',()=>{for(const pane of ['log','plan','history','measurements','health']){const n=core.navigationModel({pane,view:'journal',recording:true});assert.equal(n.recording,pane==='log');assert.equal(n.back,pane==='measurements');}const map=core.navigationModel({pane:'log',view:'map',recording:true});assert.equal(map.recording,false);assert.equal(map.back,true);assert.equal(map.primary,'map');});

test('new default targets are three, explicit custom targets and earlier reference defaults are preserved',()=>{
 const actor={id:'a',planTemplate:'he'},now=plans.getWeekPlan(actor,null),old=plans.getWeekPlan(actor,null,{legacyDefaults:true});
 assert.equal(now.days[1].moves[0].targetSets,3);assert.equal(old.days[1].moves[0].targetSets,2);
 assert.equal(now.days[1].moves.find(m=>m.id==='preset:plank').targetSets,1);
 const custom={1:{...old.days[1],moves:[{id:'preset:leg-press',name:'倒蹬',target:'5 组 × 10 次',targetSets:5}]}};
 assert.equal(plans.getWeekPlan(actor,custom).days[1].moves[0].targetSets,5);
 assert.equal(plans.resolveDayPlan(actor,null,'2020-01-06','2026-12-08').moves[0].targetSets,2);
 assert.equal(plans.planStatus(now.days[1],progress([row('one','preset:leg-press'),row('two','preset:leg-press'),row('three','preset:leg-press')])).moves[0].complete,true);
});

test('confirmed joint week is dated, identical for both templates, and keeps custom plans and history intact',()=>{
 const a={id:'a',planTemplate:'he'},b={id:'b',planTemplate:'yu'},tot=d=>d.moves.reduce((n,m)=>n+plans.targetSets(m),0),dates=['2026-12-08','2026-12-10','2026-12-11'];
 for(const [i,date] of dates.entries()){
  const x=plans.resolveDayPlan(a,null,date,'2026-12-08'),y=plans.resolveDayPlan(b,null,date,'2026-12-08');
  assert.deepEqual(x.moves,y.moves);assert.equal(x.moves.length,4);assert.equal(tot(x),[14,15,14][i]);
  assert.ok(x.moves.every(m=>m.pointId&&m.targetSets>=3&&m.targetSets<=4));
 }
 assert.equal(plans.resolveDayPlan(a,null,dates[0],dates[0]).moves[0].id,'preset:bench-press');
 assert.equal(plans.resolveDayPlan(a,null,dates[1],dates[0]).moves[1].pointId,'eq-15');
 assert.equal(plans.resolveDayPlan(a,null,dates[1],dates[0]).moves[1].id,'preset:seated-leg-curl');
 const original=plans.getDayPlan(a,null,1,{date:'2026-12-07',legacyDefaults:true});
 assert.deepEqual(plans.resolveDayPlan(a,null,'2026-12-07','2026-12-08').moves,original.moves);
 const future=plans.resolveDayPlan(a,null,'2026-12-15','2026-12-15');assert.equal(future.moves[0].targetSets,3);
 const custom={2:{...plans.getDayPlan(a,null,2,{date:'2026-12-08'}),moves:[{id:'preset:bench-press',targetSets:5}]}};
 assert.equal(plans.resolveDayPlan(a,custom,dates[0],dates[0]).moves[0].targetSets,5);
 const archived={...a,planVersions:[{from:'2026-12-01',basis:'effective',days:{2:{...original,moves:[{id:'preset:leg-press',targetSets:2}]}}}]};
 assert.equal(plans.resolveDayPlan(archived,null,'2026-12-01','2026-12-08').moves[0].targetSets,2);
 const eq=JSON.parse(readFileSync('equipment.json','utf8')).equipment.find(m=>m.id==='eq-15');
 assert.equal(eq.name,'坐姿腿弯举机');assert.deepEqual(eq.suggestedMoves,['seated-leg-curl']);
});
