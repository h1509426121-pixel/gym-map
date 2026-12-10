import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readSource} from '../scripts/source-bundle.mjs';

const source=readSource('src/measurements.js');

test('Xiaomi health reader follows the exact health_read RPC contract',()=>{
  assert.match(source,/\/rest\/v1\/rpc\/health_read/);
  assert.match(source,/method:\s*'POST'/);
  assert.match(source,/headers:\s*\{\s*apikey:\s*healthConfig\.supabasePublishableKey,\s*'Content-Type':\s*'application\/json'/s);
  assert.doesNotMatch(source,/Authorization\s*:/i);
  assert.match(source,/p_health_password:\s*password/);
  assert.match(source,/p_from:\s*healthDateString\(days\)/);
  assert.match(source,/p_to:\s*healthDateString\(0\)/);
  assert.match(source,/p_limit:\s*limit/);
  assert.match(source,/data\?\.ok\s*!==\s*true/);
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

test('device mode exposes all requested metrics and persists an independently bound code',()=>{
  assert.match(source,/persistCode:\s*true/);
  for(const field of ['weight_kg','body_fat_pct','skeletal_muscle_mass_kg','muscle_mass_kg','sleep_minutes','sleep_deep_minutes','sleep_light_minutes','sleep_score','resting_hr_bpm']){
    assert.ok(source.includes(field),'missing field '+field);
  }
  assert.match(source,/localStorage\.setItem\(scoped\(healthKeys\.syncCode\),\s*password\)/);
  assert.match(source,/localStorage\.removeItem\(scoped\(healthKeys\.syncCode\)\)/);
  assert.match(source,/localStorage\.removeItem\(scoped\(healthKeys\.cache\)\)/);
  assert.match(source,/healthOwner === actor\(\)/);
  assert.match(source,/cached\?\.owner === healthOwner/);
  assert.match(source,/epoch!==healthEpoch/);
  assert.match(source,/<canvas\b/);
  assert.match(source,/healthCacheAvailable/);
  // Health binding, cache and local records must resolve through the account scope.
  assert.match(source,/const scoped = k => \(window\.EasyAccountScope/);
});

test('normalizeHealthPayload and callHealthRead behavioral tests in source code contract', () => {
  // Array wrapping & object normalization
  assert.match(source, /Array\.isArray\(raw\)\s*\?\s*raw\[0\]\s*:\s*raw/);
  assert.match(source, /Array\.isArray\(payload\?\.body_measurements\)/);
  assert.match(source, /Array\.isArray\(payload\?\.daily_summaries\)/);

  // ok !== true checks & error messages
  assert.match(source, /data\?\.ok\s*!==\s*true\s*&&\s*payload\?\.ok\s*!==\s*true/);
  assert.match(source, /INVALID_ARGUMENTS/);
  assert.match(source, /HEALTH_AUTH_FAILED/);
  assert.match(source, /HEALTH_ACCESS_NOT_CONFIGURED/);

  // HTTP error handling
  assert.match(source, /if\s*\(!resp\.ok\)\s*throw\s*new\s*Error/);

  // Cache pollution protection & owner verification
  assert.match(source, /cached\?\.owner\s*===\s*healthOwner/);
  assert.match(source, /healthOwner\s*===\s*actor\(\)/);
  assert.match(source, /localStorage\.removeItem\(scoped\(healthKeys\.cache\)\)/);
});

