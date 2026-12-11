import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const scope={window:{}};vm.runInNewContext(readFileSync('src/record-core.js','utf8'),scope);
const core=scope.window.GymRecordCore;
const ctx=core.context('a','2026-12-08','normal','bench','machine');
const row={id:'set-1',day:'2026-12-08',profileId:'a',movementId:'bench',equipmentId:'machine',weight:25,reps:12,rir:null,updatedAt:'v1'};
test('context and data validation',()=>{assert.ok(Object.isFrozen(ctx));assert.equal(core.recordError(ctx,row,'2026-12-08',{weighted:true}),'');for(const changed of [{profileId:'b'},{equipmentId:'other'},{day:'2026-12-07'},{weight:-1},{reps:0}])assert.ok(core.recordError(ctx,{...row,...changed},'2026-12-08',{weighted:true}));assert.ok(core.recordError(ctx,row,'2026-12-09',{weighted:true}));});
test('calendar dates',()=>{assert.equal(core.validDate('2024-02-29'),true);for(const x of ['2026-02-29','2026-04-31','2026-00-01','2026-12-00'])assert.equal(core.validDate(x),false);});
test('draft isolation and retention',()=>{const variants=[core.context('b',ctx.localDate,'normal','bench','machine'),core.context('a','2026-12-07','backfill','bench','machine'),core.context('a',ctx.localDate,'normal','row','machine'),core.context('a',ctx.localDate,'normal','bench','other'),core.context('a',ctx.localDate,'normal','bench','machine','old')];assert.equal(new Set([ctx,...variants].map(core.draftKey)).size,6);assert.equal(core.readDraftRows(Array.from({length:301},(_,i)=>[String(i),{weight:'25'}])).size,301);});
test('precise operations and stale edit conflict',()=>{const next={sets:[]};assert.equal(core.writeSet(next,row,null),true);assert.equal(core.writeSet(next,row,null),false);const updated={...row,reps:9,updatedAt:'v2'};assert.equal(core.writeSet(next,updated,{...row,updatedAt:'wrong'}),false);assert.equal(core.writeSet(next,updated,row),true);assert.equal(core.setOperation(updated).payload.reps,9);assert.equal(core.setOperation(updated,true).deleted,true);});
test('synthetic 10k/50k/100k mutations; not end-to-end storage',()=>{for(const n of [10000,50000,100000]){const state={sets:Array.from({length:n},(_,i)=>({...row,id:'fixture-'+i}))};const last=state.sets.at(-1),start=performance.now();assert.equal(core.writeSet(state,{...last,reps:9,updatedAt:'v2'},last),true);assert.equal(core.writeSet(state,row,null),true);console.log(n+' rows: exact edit and insert '+(performance.now()-start).toFixed(2)+' ms');assert.equal(state.sets.length,n+1);}});

test('preserve unknown fields on legacy edit and exclude invalid plan sets',()=>{const prev={...row,extraLegacyField:{keep:true}};const next={sets:[prev]};assert.equal(core.writeSet(next,{...row,reps:10,updatedAt:'v2'},prev),true);assert.equal(next.sets[0].extraLegacyField.keep,true);const bad=[{...row,mode:'total',weight:-1},{...row,mode:'unknown'},{...row,mode:'total',reps:1000}];assert.equal(core.trainingProgress(bad,[],false,m=>m==='total').validSets.length,0);});
test('missing macros never become zero; explicit zero and manual extras survive',()=>{const meal={unit:'portion',quantity:2,base:{energy:100,protein:null,carb:0,fat:4}};const p=core.mealProjection([meal]);assert.equal(p.energy.total,200);assert.equal(p.protein.total,null);assert.equal(p.carb.total,0);const a=core.mealChange({values:{protein:10,water:250}},[meal]);assert.equal(a.values.protein,undefined);assert.equal(a.nutritionRemainder.protein,10);assert.equal(a.values.water,250);const b=core.mealChange({...a,meals:[meal]},[{...meal,base:{...meal.base,protein:5}}]);assert.equal(b.values.protein,20);assert.equal(b.values.carb,0);const c=core.mealChange({...b,meals:[{...meal,base:{...meal.base,protein:5}}]},[]);assert.equal(c.values.protein,10);assert.equal(c.values.energy,undefined);});
test('manual total with incomplete meals remains explicit and cannot fall below known subtotal',()=>{const meal={unit:'portion',quantity:1,base:{energy:null,protein:10,carb:0,fat:0}};const values={energy:150,protein:10,carb:0,fat:0};const m=core.manualNutrition({meals:[meal]},values);assert.equal(m.nutritionOverride.energy,150);assert.throws(()=>core.mealChange({...m,values,meals:[meal]},[{...meal,base:{...meal.base,energy:200}}]));assert.equal(core.mealChange({...m,values,meals:[meal]},[meal]).values.energy,150);});
const planScope={window:{}};vm.runInNewContext(readFileSync('src/plans.js','utf8'),planScope);const plans=planScope.window.GymPlans;
test('dated weekly plan edits preserve earlier days without inventing older history',()=>{const person={id:'a',planTemplate:'he'},before=plans.getWeekPlan(person,null).days,override={1:{...before[1],title:'new title'}},after=plans.getWeekPlan(person,override).days;assert.equal(plans.recordPlanTransition(person,before,after,'2026-12-09'),true);const historical=plans.resolveDayPlan(person,override,'2026-12-07','2026-12-09');assert.equal(historical.title,before[1].title);assert.equal(historical.historyBasis,'修改前参考计划');assert.equal(plans.resolveDayPlan(person,override,'2026-12-14','2026-12-09').title,'new title');assert.match(plans.resolveDayPlan(person,override,'2026-11-30','2026-12-09').historyBasis,/未留档/);assert.equal(plans.recordPlanTransition(person,after,after,'2026-12-09'),false);});

test('dated plan revisions survive legacy type serialization and stay distinct from current overrides',()=>{const p={id:'plan:a:revision:2026-12-08',profileId:'a',entryType:'plan',version:{from:'2026-12-08',days:{1:{title:'old'}}}};assert.equal(core.isPlanVersion(p),true);assert.equal(core.planEntryType(p),'planVersion');assert.equal(core.planEntryType({id:'plan:a:1',profileId:'a',weekday:1}),'planDay');assert.equal(core.planEntryType({id:'plan:a',profileId:'a',days:{}}),'plan');});
test('product scroll ownership cannot regress to raw ancestor scrollIntoView or duplicate keyboard inset',()=>{for(const file of ['src/index.html','src/journal.js','src/plans.js','src/measurements.js','src/map.js','src/map-catalog.js','src/app-settings.js'])assert.doesNotMatch(readFileSync(file,'utf8'),/\.scrollIntoView\s*\(/,file);assert.doesNotMatch(readFileSync('src/styles.css','utf8'),/--journal-keyboard-offset/);});

test('passive sync throttles idle polling without delaying pending writes or reconnect',()=>{
  const state={visible:true,online:true,inFlight:false,pending:0,now:100000,nextSyncAt:0,lastSyncSuccess:90000,minInterval:90000};
  assert.equal(core.shouldSyncPassively(state),false);
  assert.equal(core.shouldSyncPassively({...state,pending:1}),true);
  assert.equal(core.shouldSyncPassively({...state,pending:-1}),true);
  assert.equal(core.shouldSyncPassively({...state,lastSyncSuccess:0}),true);
  assert.equal(core.shouldSyncPassively({...state,now:180000}),true);
  assert.equal(core.shouldSyncPassively({...state,minInterval:5000}),true);
  for(const changed of [{visible:false},{online:false},{inFlight:true},{nextSyncAt:100001}])
    assert.equal(core.shouldSyncPassively({...state,pending:1,...changed}),false);
});

test('other sport contexts are frozen and isolated by person, day, entry and edit revision',()=>{
  const c=core.sportContext('a','2026-12-08','normal','badminton');
  assert.ok(Object.isFrozen(c));
  assert.equal(core.sportContextError(c,'a','2026-12-08','2026-12-08'),'');
  assert.ok(core.sportContextError(c,'b','2026-12-08','2026-12-08'));
  assert.ok(core.sportContextError(c,'a','2026-12-08','2026-12-09'));
  const past=core.sportContext('a','2026-12-08','backfill','badminton');
  assert.equal(core.sportContextError(past,'a','2026-12-08','2026-12-09'),'');
  assert.equal(core.sportDraftKey(c),core.sportDraftKey(past));
  const variants=[c,core.sportContext('b',c.day,c.mode,c.formKey),core.sportContext('a','2026-12-07','backfill',c.formKey),core.sportContext('a',c.day,c.mode,'tennis'),core.sportContext('a',c.day,c.mode,'','old','v1'),core.sportContext('a',c.day,c.mode,'','old','v2')];
  assert.equal(new Set(variants.map(core.sportDraftKey)).size,variants.length);
  assert.notEqual(core.sportDraftKey(c),core.draftKey(core.context('a',c.day,c.mode,'sport-v1','badminton')));
});
test('other sport writes reject wrong owner/date, duplicate inserts, deleted or stale edits',()=>{
  const c=core.sportContext('a','2026-12-08','normal','');
  const row={id:'sport-1',profileId:'a',day:c.day,updatedAt:'v1',sportName:'羽毛球'};
  const next={sports:[]};
  assert.equal(core.writeSport(next,{...row,profileId:'b'},c),false);
  assert.equal(core.writeSport(next,{...row,day:'2026-12-07'},c),false);
  assert.equal(core.writeSport(next,row,c),true);
  assert.equal(core.writeSport(next,row,c),false);
  const edit=core.sportContext('a',c.day,'normal','','sport-1','v1');
  assert.equal(core.writeSport(next,{...row,id:'another'},edit),false);
  assert.equal(core.writeSport(next,{...row,updatedAt:'v2',sportName:'网球'},edit),true);
  assert.equal(core.writeSport(next,row,edit),false);
  assert.equal(core.writeSport({sports:[]},row,edit),false);
  assert.equal(next.sports.length,1);assert.equal(next.sports[0].sportName,'网球');
});

test('station replacement distinguishes same movement, explicit alternative and unrelated',()=>{
 const c={id:'a',moveId:'row',alternatives:['pull']},item=(id,moves,category='背')=>({id,moves,category});
 assert.equal(core.equipmentRelation(c,item('a',['row']),'row'),'current');
 assert.equal(core.equipmentRelation(c,item('b',['row','press']),'row'),'same');
 assert.equal(core.equipmentRelation(c,item('b',['row','press']),'press'),'unrelated');
 assert.equal(core.equipmentRelation(c,item('c',['pull']),'pull'),'alternative');
 assert.equal(core.equipmentRelation(c,item('d',['press']),'press'),'unrelated');
 assert.equal(core.equipmentRelation(c,item('e',['row'],'收纳'),'row'),'unrelated');
 assert.equal(core.equipmentRelation(c,item('f',['pull']),'row'),'unrelated');
});

test('storage registry covers all persisted keys and operations build exact payloads',()=>{
  const reg=core.storageRegistry;
  for(const key of ['gym-map-training-v1','gym-map-measurements-v1','gym-map-health-local-v1','easy-pro-convenience-v1','easy-pro-training-drafts-v1','easy-pro-measure-drafts-v1','easy-pro-health-drafts-v1','easy-pro-theme','easy-pro-measure-metric-v1','easy-pro-haptic','easy-pro-delight']){
    assert.ok(reg.backupKeys.includes(key),'missing backupKey: '+key);
  }
  const sp=core.sportOperation({id:'sport:s1',profileId:'a',day:'2026-12-08',sportName:'羽毛球'});
  assert.equal(sp.kind,'activity');assert.equal(sp.item_id,'sport:s1');assert.equal(sp.payload.entryType,'sport');
  assert.equal(core.sportOperation({id:'s1'},true).item_id,'sport:s1');
  const bp=core.bodyOperation({profileId:'a',day:'2026-12-08',weight:70});
  assert.equal(bp.kind,'activity');assert.equal(bp.item_id,'body:a:2026-12-08');assert.equal(bp.payload.entryType,'body');
  assert.equal(core.bodyOperation({profileId:'a',day:'2026-12-08'},true).deleted,true);
});

test('device backup and restore roundtrip preserves sport drafts, preferences and existing keys',()=>{
  const reg=core.storageRegistry;
  const sportKey=core.sportDraftKey(core.sportContext('a','2026-12-09','normal','badminton'));
  const strengthKey=core.draftKey(core.context('a','2026-12-09','normal','preset:bench-press','eq-29'));
  const source=new Map([
    [reg.convenience,JSON.stringify({
      [JSON.stringify(['weighing','eq-29','a'])]:'total',
      [JSON.stringify(['water-capacity','a'])]:350,
      [JSON.stringify(['weight-step','eq-29','total'])]:1.25,
    })],
    [reg.trainingDrafts,JSON.stringify([
      [sportKey,{'sport-name':'羽毛球','sport-duration':'45','sport-intensity':'high','sport-note':'双打',extra:'drop'}],
      [strengthKey,{mode:'total',weight:'60',reps:'10',rir:'2'}],
    ])],
    [reg.measureMetric,JSON.stringify({a:'bodyFat',b:'waist'})],
    [reg.haptic,'off'],
    [reg.delight,'on'],
    [reg.theme,'dark'],
    [reg.training,JSON.stringify({sets:[row],_syncOutbox:{x:{deleted:false}}})],
  ]);
  const keys=[...source.keys()];
  const text=core.collectDeviceBackup({length:keys.length,key:i=>keys[i],getItem:k=>source.get(k)??null},'3.8.40');
  const existing=new Map([[reg.theme,'light'],[reg.measureMetric,JSON.stringify({a:'weight'})]]);
  const plan=core.planDeviceRestore(text,k=>existing.get(k)??null);
  assert.equal(plan.training,1);assert.equal(plan.pending,1);
  assert.equal(plan.changes.has(reg.theme),false);
  const conv=JSON.parse(plan.changes.get(reg.convenience));
  assert.equal(conv[JSON.stringify(['water-capacity','a'])],350);
  assert.equal(conv[JSON.stringify(['weight-step','eq-29','total'])],1.25);
  const drafts=new Map(JSON.parse(plan.changes.get(reg.trainingDrafts)));
  assert.deepEqual(drafts.get(sportKey),{'sport-name':'羽毛球','sport-duration':'45','sport-intensity':'high','sport-note':'双打'});
  assert.deepEqual(drafts.get(strengthKey),{mode:'total',weight:'60',reps:'10'});
  assert.deepEqual(JSON.parse(plan.changes.get(reg.measureMetric)),{a:'weight',b:'waist'});
  assert.equal(plan.changes.get(reg.haptic),'off');
  assert.equal(plan.changes.get(reg.delight),'on');
});


test('reference follows same-context ordinal, independently of previous-set input',()=>{
  const a={day:'2026-12-07',id:'first',reps:8},b={...a,id:'second',reps:6},old={...a,day:'2026-12-06',id:'older'};
  const historical=[old,a,b];
  assert.equal(core.setReference([],historical).aligned,a);
  const current={...a,day:'2026-12-08',id:'today',reps:10};
  const second=core.setReference([current],historical);
  assert.equal(second.previous,current);assert.equal(second.ordinal,2);assert.equal(second.aligned,b);
  assert.equal(core.setReference([current,current],historical).aligned,null);
  assert.equal(core.setReference([],[]).aligned,null);
  assert.equal(historical[0],old);
});


test('external equipment IDs isolate venues and unknown equipment cannot create growth claims',()=>{
  const a='venue:venue-aaa:machine-aaa',b='venue:venue-bbb:machine-aaa',unknown='venue:venue-aaa:unknown';
  assert.equal(core.venueEquipment(a).venue,'venue-aaa');assert.equal(core.venueEquipment(unknown).known,false);assert.equal(core.venueEquipment('eq-28'),null);
  const set={...row,mode:'total',setType:'work',equipmentId:a};assert.equal(core.growthEligible(set),true);assert.equal(core.growthEligible({...set,equipmentId:unknown}),false);
  assert.notEqual(core.growthKey(set),core.growthKey({...set,equipmentId:b}));
  assert.equal(core.venuePreference(['venue-v1','venue-aaa'],{name:' Gym '}).name,'Gym');
  assert.equal(core.venuePreference(['venue-equipment-v1',unknown],{name:'Machine',moveId:'bench'}),null);
});


test('local venue and equipment metadata restore supplements missing identities only',()=>{
 const k=core.storageRegistry.convenience,v=JSON.stringify(['venue-v1','venue-aaa']),g=JSON.stringify(['venue-equipment-v1','venue:venue-aaa:machine-aaa']);
 const text=JSON.stringify({format:'easy-pro-device-backup',version:1,values:{[k]:JSON.stringify({[v]:{name:'Gym'},[g]:{name:'Press',moveId:'bench'},'active-venue-v1':'venue-aaa'})}});
 const result=core.planDeviceRestore(text,key=>key===k?JSON.stringify({[v]:{name:'Existing'}}):null);
 const merged=JSON.parse(result.changes.get(k));assert.equal(merged[v].name,'Existing');assert.equal(merged[g].name,'Press');assert.equal(merged['active-venue-v1'],undefined);
});

test('device restore rechecks the exact plan after consent; no stale overwrite or queue replay',()=>{
 const reg=core.storageRegistry,key=reg.convenience,k=JSON.stringify(['water-capacity','a']);
 const text=JSON.stringify({format:'easy-pro-device-backup',version:1,values:{[key]:JSON.stringify({[k]:350}),[reg.theme]:'dark',[reg.training]:JSON.stringify({sets:[row],_syncOutbox:{a:{kind:'set'}}}),[reg.syncQueue]:JSON.stringify({a:{kind:'set'}})}});
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const p=core.planDeviceRestore(text,storage.getItem);
 map.set(reg.theme,'light');
 assert.throws(()=>core.applyDeviceRestore(text,storage,p.changes),/变化/);
 assert.equal(map.get(reg.theme),'light');assert.equal(map.has(key),false);
 core.applyDeviceRestore(text,storage,core.planDeviceRestore(text,storage.getItem).changes);
 assert.equal(JSON.parse(map.get(key))[k],350);assert.equal(map.has(reg.training),false);assert.equal(map.has(reg.syncQueue),false);
});
test('device restore rolls back only its own writes on quota failure',()=>{
 const reg=core.storageRegistry,k=JSON.stringify(['water-capacity','a']);
 const text=JSON.stringify({format:'easy-pro-device-backup',version:1,values:{[reg.convenience]:JSON.stringify({[k]:350}),[reg.theme]:'dark'}});
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>{if(k===reg.theme)throw Error('quota');map.set(k,v);},removeItem:k=>map.delete(k)};
 assert.throws(()=>core.applyDeviceRestore(text,storage,core.planDeviceRestore(text,storage.getItem).changes),/撤回/);
 assert.equal(map.size,0);
 map.set(reg.convenience,'[]');assert.throws(()=>core.planDeviceRestore(text,storage.getItem),/格式/);assert.equal(map.get(reg.convenience),'[]');
});
test('pending evidence retains both sources even when operation keys collide',()=>{
 const a={kind:'set',item_id:'x',deleted:false,payload:{weight:20}},b={kind:'set',item_id:'x',deleted:true};
 const rows=core.pendingBackupEntries({_syncOutbox:{same:b}},{same:a});
 assert.equal(rows.length,2);assert.equal(rows[0].source,'legacy-queue');assert.equal(rows[0].payload.weight,20);assert.equal(rows[1].source,'durable-outbox');assert.equal(rows[1].deleted,true);
});

// An account restore may never replay a sync queue or a stale cloud sequence.
test('an account restore drops the sync queue, the cloud sequence and the durable outbox',()=>{
 const reg=core.storageRegistry,owner='00000000-0000-4000-8000-000000000001';
 const prefix='easy-pro-account-scope:'+owner+':';
 const training={_schemaVersion:1,profiles:[{id:'self',name:'我'}],movements:[],sets:[{id:'s1',weight:20}],activities:[],sports:[],bodyStats:[],plans:[],correctionBackups:[],
  _syncOutbox:{'set:s1':{kind:'set',item_id:'s1',deleted:false,payload:{id:'s1'},ver:'v1'}}};
 const text=JSON.stringify({format:'easy-pro-device-backup',version:1,owner,values:{
  [prefix+reg.training]:JSON.stringify(training),
  [prefix+reg.syncQueue]:JSON.stringify({'set:s1':{kind:'set',item_id:'s1',deleted:true}}),
  [prefix+reg.syncSeq]:'42',
  [prefix+reg.syncConnected]:'1'}});
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const plan=core.planDeviceRestore(text,storage.getItem,owner);
 core.applyDeviceRestore(text,storage,plan.changes,owner);
 const restored=JSON.parse(map.get(prefix+reg.training));
 assert.equal(restored.sets.length,1);
 assert.equal(restored._syncOutbox,undefined);
 assert.equal(map.has(prefix+reg.syncQueue),false);
 assert.equal(map.has(prefix+reg.syncSeq),false);
 assert.equal(map.has(prefix+reg.syncConnected),false);
});
