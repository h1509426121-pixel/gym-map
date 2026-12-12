import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readSource} from '../scripts/source-bundle.mjs';

const source=readSource('src/measurements.js');

test('the device read goes through the verified account session and carries no health password',()=>{
  assert.match(source,/window\.EasyAccountAccess\.readHealth\(\{p_from:healthDateString\(HEALTH_WINDOW_DAYS-1\),p_to:healthDateString\(\),p_limit:500\}/);
  assert.doesNotMatch(source,/health_read/);
  assert.doesNotMatch(source,/p_health_password/);
  assert.doesNotMatch(source,/健康口令/);
  assert.doesNotMatch(source,/easypro_health_sync_code_v1/);
  assert.doesNotMatch(source,/easypro_health_owner_v1/);
  assert.doesNotMatch(source,/\/functions\/v1\//);
});

function healthTimeLabelFrom(source){
  const start=source.indexOf('function healthTimeLabel(value) {');
  assert.notEqual(start,-1,'healthTimeLabel is missing');
  let depth=0,end=source.indexOf('{',start);
  for(;end<source.length;end++){
    if(source[end]==='{')depth++;
    else if(source[end]==='}'&&--depth===0)break;
  }
  return new Function('dateLabel',source.slice(start,end+1)+'\nreturn healthTimeLabel;')(date=>'DAY:'+date);
}

test('date-only health timestamps keep their calendar day',()=>{
  const healthTimeLabel=healthTimeLabelFrom(source);
  assert.equal(healthTimeLabel('2026-12-09'),'DAY:2026-12-09');
});

function functionFrom(name){
  const start=source.indexOf('function '+name+'(');
  assert.notEqual(start,-1,name+' is missing');
  let depth=0,end=source.indexOf('{',start);
  for(;end<source.length;end++){
    if(source[end]==='{')depth++;
    else if(source[end]==='}'&&--depth===0)break;
  }
  return new Function(source.slice(start,end+1)+'\nreturn '+name+';')();
}
const normalizeHealthPayload=functionFrom('normalizeHealthPayload');
const healthRecordedTimeLabel=(()=>{
  const start=source.indexOf('function healthRecordedTimeLabel(value) {');
  assert.notEqual(start,-1,'healthRecordedTimeLabel is missing');
  let depth=0,end=source.indexOf('{',start);
  for(;end<source.length;end++){
    if(source[end]==='{')depth++;
    else if(source[end]==='}'&&--depth===0)break;
  }
  return new Function('dateLabel','healthTimeLabel',source.slice(start,end+1)+'\nreturn healthRecordedTimeLabel;')(date=>'DAY:'+date,healthTimeLabelFrom(source));
})();

test('a device row keeps provenance, every provided metric and the untouched raw record',()=>{
  const row={measured_at:'2026-12-11T00:30:00+08:00',source:'xiaomi_scale',source_record_id:'rec-1',device:'scale-abc',
    time_precision:'exact',updated_at:'2026-12-11T09:00:00+00:00',weight_kg:68.6,body_fat_pct:18.3,
    skeletal_muscle_mass_kg:31.8,muscle_mass_kg:52.1,fat_mass_kg:12.5,bmi:22.4,muscle_rate_pct:44.5,
    bone_mass_kg:3.1,visceral_fat_level:6,basal_metabolism_kcal:1520,body_score:88,whr:0.84};
  const out=normalizeHealthPayload({body_measurements:[row],daily_summaries:[],last_sync_at:'2026-12-11T09:00:00+00:00'});
  const body=out.body[0];
  assert.equal(body.measuredAt,row.measured_at);
  assert.equal(body.source,'xiaomi_scale');
  assert.equal(body.sourceRecordId,'rec-1');
  assert.equal(body.device,'scale-abc');
  assert.equal(body.timePrecision,'exact');
  assert.equal(body.updatedAt,row.updated_at);
  assert.equal(body.weight,68.6);
  assert.equal(body.bodyFatPct,18.3);
  assert.equal(body.skeletalMuscle,31.8);
  assert.equal(body.muscleMass,52.1);
  assert.equal(body.fatMass,12.5);
  assert.equal(body.bmi,22.4);
  assert.equal(body.muscleRate,44.5);
  assert.equal(body.boneMass,3.1);
  assert.equal(body.visceralFat,6);
  assert.equal(body.basalMetabolism,1520);
  assert.equal(body.bodyScore,88);
  assert.equal(body.whr,0.84);
  assert.deepEqual(body.raw,row);
  assert.equal(out.lastSyncAt,'2026-12-11T09:00:00+00:00');
});

test('a value the device did not provide stays unknown and is never derived',()=>{
  const out=normalizeHealthPayload({body_measurements:[{measured_at:'2026-12-11T00:30:00+08:00',source:'xiaomi_scale',weight_kg:70,body_fat_pct:20}],daily_summaries:[]});
  assert.equal(out.body[0].fatMass,null);
  assert.equal(out.body[0].bmi,null);
  assert.equal(out.body[0].muscleMass,null);
  assert.equal(out.body[0].boneMass,null);
  assert.ok(!source.includes('Math.round(Number(record.weight_kg)'),'no derived fat mass may remain');
});

test('a record without a known source is reported as unknown instead of being assumed',()=>{
  const out=normalizeHealthPayload({body_measurements:[
    {measured_at:'2026-12-11T00:30:00+08:00',weight_kg:70},
    {measured_at:'2026-12-10T00:30:00+08:00',source:'other_vendor',weight_kg:69},
  ],daily_summaries:[{summary_date:'2026-12-10',sleep_minutes:400}]});
  assert.equal(out.body[0].source,null);
  assert.equal(out.body[1].source,null);
  assert.equal(out.daily[0].source,null);
});

test('a repeated import of the same measurement is shown once and keeps the newest revision',()=>{
  const out=normalizeHealthPayload({body_measurements:[
    {measured_at:'2026-12-11T08:30:00Z',weight_kg:70,updated_at:'2026-12-11T09:00:00Z'},
    {measured_at:'2026-12-11T08:30:00Z',weight_kg:70.4,updated_at:'2026-12-11T10:00:00Z'},
    {measured_at:'2026-12-10T08:30:00Z',weight_kg:69.8,updated_at:'2026-12-10T09:00:00Z'},
  ],daily_summaries:[
    {summary_date:'2026-12-11',sleep_minutes:400,updated_at:'2026-12-11T09:00:00Z'},
    {summary_date:'2026-12-11',sleep_minutes:420,updated_at:'2026-12-11T10:00:00Z'},
  ]});
  assert.equal(out.body.length,2);
  assert.equal(out.body[0].measuredAt,'2026-12-11T08:30:00Z');
  assert.equal(out.body[0].weight,70.4);
  assert.equal(out.body[1].measuredAt,'2026-12-10T08:30:00Z');
  assert.equal(out.daily.length,1);
  assert.equal(out.daily[0].sleepMin,420);
});

test('a record without weight is kept instead of being dropped',()=>{
  const out=normalizeHealthPayload({body_measurements:[{measured_at:'2026-12-11T08:30:00Z',body_fat_pct:18.3}],daily_summaries:[]});
  assert.equal(out.body.length,1);
  assert.equal(out.body[0].weight,null);
  assert.equal(out.body[0].bodyFatPct,18.3);
});

test('daily summaries keep every provided field',()=>{
  const out=normalizeHealthPayload({body_measurements:[],daily_summaries:[{summary_date:'2026-12-11',source:'xiaomi_band',
    steps:8123,sleep_minutes:430,sleep_deep_minutes:90,sleep_light_minutes:300,sleep_rem_minutes:40,
    sleep_awake_minutes:12,sleep_score:81,resting_hr_bpm:57}]});
  const row=out.daily[0];
  assert.equal(row.source,'xiaomi_band');
  assert.equal(row.steps,8123);
  assert.equal(row.sleepRemMin,40);
  assert.equal(row.sleepAwakeMin,12);
  assert.equal(row.restingHr,57);
});

test('the recorded timestamp is shown in its own offset and never silently moved to another day',()=>{
  const recorded=healthRecordedTimeLabel('2026-12-11T00:30:00+08:00');
  assert.match(recorded,/DAY:2026-12-11 00:30(?::00)?（UTC\+08:00）/);
  const local=new Date('2026-12-11T00:30:00+08:00');
  const localDay=[local.getFullYear(),String(local.getMonth()+1).padStart(2,'0'),String(local.getDate()).padStart(2,'0')].join('-');
  if(localDay!=='2026-12-11')assert.match(recorded,/本机时区显示为/);
  else assert.doesNotMatch(recorded,/本机时区显示为/);
  assert.equal(healthRecordedTimeLabel('2026-12-09'),'DAY:2026-12-09');
});

test('device mode exposes all requested metrics and keeps no password storage or binding form',()=>{
  for(const field of ['weight_kg','body_fat_pct','skeletal_muscle_mass_kg','muscle_mass_kg','sleep_minutes','sleep_deep_minutes','sleep_light_minutes','sleep_score','resting_hr_bpm']){
    assert.ok(source.includes(field),'missing field '+field);
  }
  assert.doesNotMatch(source,/easypro_health_sync_code_v1|easypro_health_owner_v1|measure-device-bind|measure-device-code/);
  assert.match(source,/<canvas\b/);
  assert.match(source,/window\.EasyAccountScope\.keyFor\(owner, 'easypro_health_device_snapshot_v1'\)/);
});

test('rows written by the live collector keep their source instead of being dropped',()=>{
  const out=normalizeHealthPayload({body_measurements:[{measured_at:'2026-12-11T00:30:00+08:00',source:'mi_fitness_cloud',weight_kg:70}],daily_summaries:[{summary_date:'2026-12-11',source:'mi_fitness_cloud',sleep_minutes:400}]});
  assert.equal(out.body[0].source,'mi_fitness_cloud');
  assert.equal(out.daily[0].source,'mi_fitness_cloud');
  assert.ok(source.includes("mi_fitness_cloud: '小米运动健康'"));
});

test('the account payload is validated before anything is displayed', () => {
  assert.match(source, /Array\.isArray\(raw\)\s*\?\s*raw\[0\]\s*:\s*raw/);
  assert.match(source, /Array\.isArray\(payload\?\.body_measurements\)/);
  assert.match(source, /Array\.isArray\(payload\?\.daily_summaries\)/);
  assert.match(source, /account\.profileId === profile/);
  assert.match(source, /payload\.owner_id === owner/);
  assert.match(source, /payload\.binding === 'bound'/);
  assert.match(source, /saved\.payload\.health_owner_id !== grant\.healthOwner/);
  assert.match(source, /if \(grantIsCurrent\(\)\)/);
  assert.match(source, /request === pending && sameContext\(start,healthContext\(\)\)/);
});


test('the device read covers the imported 90 days and a failure schedules a bounded retry',()=>{
  // History import is 90 days, so the read must not stop at a shorter window.
  assert.match(source,/const HEALTH_WINDOW_DAYS = 90;/);
  assert.match(source,/p_from:healthDateString\(HEALTH_WINDOW_DAYS-1\)/);
  assert.match(source,/window\.EasyAccountAccess\.readHealth\(\{p_from:healthDateString\(HEALTH_WINDOW_DAYS-1\)/);
  // A transient failure must not silence the next attempt.
  assert.match(source,/let succeeded = false, retryable = true;/);
  assert.match(source,/if \(succeeded\) \{ lastRead = Date\.now\(\); readFailures = 0; clearRetry\(\); \}/);
  assert.match(source,/if \(retryable\) \{ readFailures = Math\.min\(readFailures \+ 1, 6\); scheduleRetry\(\); \}/);
  assert.match(source,/const retryDue=readFailures>0&&Date\.now\(\)-lastAttempt>retryDelay\(\);/);
  assert.match(source,/window\.addEventListener\('online', \(\) => \{\s*lastRead = 0; lastAttempt = 0; readFailures = 0; clearRetry\(\);/);
  // An authorization failure is not retried in a loop.
  assert.match(source,/OWNER_MISMATCH'\) retryable = false;/);
  // The device identity, the recorded zone and the stored units survive the read.
  assert.match(source,/deviceId: text\(record\?\.device_id\)/);
  assert.match(source,/recordedTimezone: text\(record\?\.recorded_timezone\)/);
  assert.match(source,/units: record\?\.units/);
  // A long imported history stays inspectable.
  assert.match(source,/showAllDeviceHistory/);
  assert.match(source,/显示全部/);
});

test('a cancelled authorization stays cancelled for the account until an explicit read',()=>{
  assert.match(source,/const REVOKED_KEY = 'easypro_health_revoked_v1';/);
  assert.match(source,/revoked = readRevoked\(\);/);
  assert.match(source,/if \(revoked && !explicit\) \{ lastRead = Date\.now\(\); return; \}/);
  assert.match(source,/void refreshDeviceHealth\(\{ explicit: true \}\);/);
  assert.match(source,/writeRevoked\(true\);/);
  assert.match(source,/writeRevoked\(false\);/);
  // The cancelled state is shown with its explanation, and no cached snapshot is read back.
  assert.match(source,/healthState = next \? \(revoked \? 'revoked' : 'idle'\) : 'unauthorized';/);
  assert.match(source,/if \(navigator\.onLine === false && !revoked\) readDeviceCache\(\);/);
});

test('a single saved metric is cleared only by its own action, and an empty input keeps the stored value',()=>{
  assert.match(source,/data-clear="\$\{field\.key\}"/);
  assert.match(source,/values\[field\.key\] = clearedKeys\.has\(field\.key\) \? null : valueFor\(baseline,field\.key\);/);
  assert.match(source,/button\.textContent = marked \? '撤销清除' : '清除此项';/);
});

test('manual and device values share one read-only view per day',()=>{
  assert.match(source,/GymRecordCore\.bodySourceRows\(records, healthData\.body, currentProfile, activeField\.key\)/);
  assert.match(source,/来源对照（按日期，最多 10 天）/);
  assert.match(source,/secondary: deviceRows\.length \? \{ records: deviceRows, value: row => row\.value \} : null/);
  assert.match(source,/function deviceBodyRecords\(\)/);
  assert.match(source,/drawOverviewTrend\(manual,device\);/);
});
