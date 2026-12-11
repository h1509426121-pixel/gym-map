// Contract checks for the Supabase Edge Function and its SQL, runnable locally:
//   node --test tests/isolated/health-edge-contract.mjs
//
// The TypeScript modules are imported directly (Node strips the types), so the
// signing, the domain parsing and the output contract are really executed. No
// network, no production project and no real credential is involved: the vectors
// and sessions below are dummy values.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

import {
  b64decode, b64encode, buildSignature, decryptResponsePayload, encryptQueryParams, rc4Crypt, signedNonce, Rc4,
} from '../../supabase/functions/xiaomi-health-sync/crypto.ts';
import {
  MiTransport, fetchHeartRateDaily, fetchSleep, fetchWeight, zonedMidnight,
} from '../../supabase/functions/xiaomi-health-sync/mifit.ts';
import {
  MEASURED_KEYS, assertDeviceSource, assertMeasuredPayload, deriveBodyValues, normalizeBodyRows, normalizeDailyRows,
  resolveRange, toIngestBody, toIngestDaily, toProvenanceRows, todayIn,
} from '../../supabase/functions/xiaomi-health-sync/normalize.ts';

const here=dirname(fileURLToPath(import.meta.url));
const root=join(here,'..','..');
const read=(p)=>readFile(join(root,p),'utf8');

// Known-answer vectors produced by the mifit 0.4.0 Python implementation.
const SSECURITY='AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=';
const NONCE='AAECAwQFBgcICQoL';
const SIGNED_NONCE='Yw0l0FbWPFMOrBM72uKLsAFvboGzGR32VPkQ6+9wunc=';

async function encryptedResponse(payload,nonce,ssecurity){
  const key=b64decode(await signedNonce(ssecurity,nonce));
  const body=b64encode(rc4Crypt(key,new TextEncoder().encode(JSON.stringify(payload))));
  return new Response(body,{status:200});
}

// The request parameters are RC4-encrypted with one continuous cipher in sorted
// key order, so they are read back the same way.
async function decryptedParams(parsed,ssecurity){
  const key=b64decode(await signedNonce(ssecurity,parsed.searchParams.get('_nonce')));
  const cipher=new Rc4(key);
  const out={};
  for(const name of [...parsed.searchParams.keys()].filter(k=>k!=='signature'&&k!=='_nonce').sort()){
    out[name]=new TextDecoder().decode(cipher.apply(b64decode(parsed.searchParams.get(name))));
  }
  return out;
}

test('the ported signing matches the mifit known-answer vectors',async()=>{
  assert.equal(await signedNonce(SSECURITY,NONCE),SIGNED_NONCE);
  const encrypted=await encryptQueryParams({
    method:'GET',path:'/app/v1/data/get_fitness_data_by_time',
    params:{data:'{"key":"weight","start_time":1,"end_time":2,"reverse":true}'},
    nonce:NONCE,ssecurity:SSECURITY,
  });
  assert.deepEqual(encrypted,{
    _nonce:NONCE,
    data:'ZMXyyDXMfddT9NccOCT45qpuiq/w7kvTfGNTrIdX81+6Hcfogsf/M78UUD85x7vmEPaZlxb6XJ3v5CQ=',
    rc4_hash__:'FcHzQCxtpNTiRMARjLFaUsLK0OzoxheIL/PKww==',
    signature:'K0MMRfGsnWb6eBnY9i6g/jZGwUQ=',
  });
  assert.equal(await buildSignature('GET','/app/v1/x',{a:'1',b:'2'},SIGNED_NONCE),'lZGrciqNpansy9uG3P54WwFDDKo=');
  const body='ZMX6wiiLZc8EoZJbciK/uf1xiuy4um+FcW9C7+IKtg6rUZmXrdWwIvRDBzEhle+gRajK0EKhRJr/o2N7yNJrQl35+8JF9zjAzhgygKnMh9D4dO1A9MSNcZ6mmzPhlmn4K8f42D5x';
  const payload=await decryptResponsePayload(body,NONCE,SSECURITY);
  assert.equal(payload.code,0);
  assert.equal(payload.result.data_list[0].time,100);
});

test('a signed weight read is parsed with its own raw row and keeps unknown values unknown',async()=>{
  const calls=[];
  const session={user_id:'u',c_user_id:'c',service_token:'t',ssecurity:SSECURITY,region:'cn',created_at:'2026-01-01T00:00:00Z'};
  const fetchImpl=async(url,init)=>{
    calls.push({url,init});
    const parsed=new URL(url);
    const nonce=parsed.searchParams.get('_nonce');
    const params=await decryptedParams(parsed,SSECURITY);
    const data=JSON.parse(params.data);
    assert.equal(data.key,'weight');
    assert.equal(data.reverse,true);
    return encryptedResponse({code:0,result:{data_list:[
      {time:200,value:JSON.stringify({time:200,weight:71,body_fat_rate:19,muscle_mass:55,skeletal_muscle_mass:30.5,muscle_rate:76,bmi:21.5,bone_mass:0})},
      {time:100,value:JSON.stringify({time:100,weight:70,body_fat_rate:18,muscle_mass:54,skeletal_muscle_mass:30,muscle_rate:75,bmi:21})},
    ],has_more:false}},nonce,SSECURITY);
  };
  const transport=new MiTransport(session,{fetchImpl,delayMs:0});
  const result=await fetchWeight(transport,100,300);
  assert.equal(calls.length,1);
  assert.equal(new URL(calls[0].url).origin,'https://hlth.io.mi.com');
  assert.equal(new URL(calls[0].url).pathname,'/app/v1/data/get_fitness_data_by_time');
  assert.equal(calls[0].init.headers.Cookie,'serviceToken=t; cUserId=c; userId=u');
  assert.equal(calls[0].init.headers.region_tag,'cn');
  assert.equal(new URL(calls[0].url).searchParams.get('signature')!==null,true);

  const rows=normalizeBodyRows(result.records,result.raw);
  assert.deepEqual(rows.map(r=>r.measured_at),[200,100]);
  assert.equal(rows[0].body_fat_pct,19);
  assert.equal(rows[0].muscle_mass_kg,55);
  assert.equal(rows[0].skeletal_muscle_mass_kg,30.5);
  assert.equal(rows[0].muscle_rate_pct,76);
  // 0 means "not measured" for this source: it must stay unknown, never a stored zero.
  assert.equal(rows[0].bone_mass_kg,null);
  assert.equal(rows[1].bmi,21);
});

test('a 401 renews the session once, persists it and retries with the new token',async()=>{
  const session={user_id:'u',c_user_id:'c',service_token:'old',ssecurity:SSECURITY,region:'cn',
    created_at:'2026-01-01T00:00:00Z',pass_token:'pass-1',device_id:'DEV'};
  const renewed=[];
  let dataCalls=0;
  const fetchImpl=async(url,init)=>{
    const parsed=new URL(url);
    if(parsed.hostname==='account.xiaomi.com'){
      assert.equal(parsed.pathname,'/pass/serviceLogin');
      assert.equal(parsed.searchParams.get('sid'),'miothealth');
      assert.equal(init.headers.Cookie,'userId=u; passToken=pass-1; deviceId=DEV');
      return new Response('&&&START&&&'+JSON.stringify({code:0,userId:'u',passToken:'pass-2',cUserId:'c',
        ssecurity:'BBECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=',nonce:123,location:'https://sts.example.com/serviceLogin'}),{status:200});
    }
    if(parsed.hostname==='sts.example.com'){
      assert.equal(parsed.searchParams.get('_userIdNeedEncrypt'),'true');
      assert.ok(parsed.searchParams.get('clientSign'));
      return new Response('',{status:302,headers:{'Set-Cookie':'miothealth_serviceToken=new-token; Path=/'}});
    }
    dataCalls+=1;
    if(dataCalls===1)return new Response('',{status:401});
    assert.equal(init.headers.Cookie,'serviceToken=new-token; cUserId=c; userId=u');
    return encryptedResponse({code:0,result:{data_list:[],has_more:false}},parsed.searchParams.get('_nonce'),
      'BBECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=');
  };
  const transport=new MiTransport(session,{fetchImpl,delayMs:0,onRenew:async(s)=>{renewed.push(s);}});
  const result=await fetchWeight(transport,100,200);
  assert.equal(result.records.length,0);
  assert.equal(dataCalls,2);
  assert.equal(renewed.length,1);
  assert.equal(renewed[0].service_token,'new-token');
  assert.equal(renewed[0].pass_token,'pass-2');
  assert.equal(renewed[0].region,'cn');
  assert.equal(transport.session.service_token,'new-token');
});

test('daily sleep and heart rate merge into one row per China-region date',async()=>{
  const session={user_id:'u',c_user_id:'c',service_token:'t',ssecurity:SSECURITY,region:'cn',created_at:'2026-01-01T00:00:00Z'};
  const dayKey=Math.floor(Date.UTC(2026,11,10)/1000);
  const fetchImpl=async(url)=>{
    const parsed=new URL(url);
    const nonce=parsed.searchParams.get('_nonce');
    const params=await decryptedParams(parsed,SSECURITY);
    const data=JSON.parse(params.data);
    assert.equal(data.tag,'daily_report');
    const list=data.key==='sleep'
      ? [{time:dayKey,value:JSON.stringify({total_duration:430,sleep_deep_duration:90,sleep_light_duration:300,sleep_rem_duration:40,sleep_awake_duration:12,avg_hr:0})}]
      : [{time:dayKey,value:JSON.stringify({avg_hr:70,max_hr:120,min_hr:50,avg_rhr:57})}];
    return encryptedResponse({code:0,result:{data_list:list,has_more:false}},nonce,SSECURITY);
  };
  const transport=new MiTransport(session,{fetchImpl,delayMs:0});
  const start=zonedMidnight('2026-12-10','Asia/Shanghai');
  const end=zonedMidnight('2026-12-11','Asia/Shanghai')-1;
  const sleep=await fetchSleep(transport,start,end,'Asia/Shanghai');
  const heart=await fetchHeartRateDaily(transport,start,end,'Asia/Shanghai');
  assert.equal(sleep.records[0].date,'2026-12-10');
  assert.equal(sleep.records[0].asleep_min,430);
  assert.equal(sleep.records[0].avg_hr_bpm,null,'0 bpm means not measured');
  assert.equal(heart.records[0].resting_bpm,57);
  const daily=normalizeDailyRows(sleep.records,heart.records);
  assert.equal(daily.length,1);
  assert.deepEqual(daily[0],{summary_date:'2026-12-10',source:'xiaomi_band',sleep_minutes:430,sleep_deep_minutes:90,
    sleep_light_minutes:300,sleep_rem_minutes:40,sleep_awake_minutes:12,resting_hr_bpm:57});
});

test('the watermark rule is 90 days first, then the last success minus 3 days',()=>{
  assert.deepEqual(resolveRange(null,null,'2026-12-11'),{from:'2026-09-13',to:'2026-12-11'});
  assert.deepEqual(resolveRange(null,'2026-12-11','2026-12-11'),{from:'2026-12-08',to:'2026-12-11'});
  assert.deepEqual(resolveRange(null,'2026-12-01','2026-12-11'),{from:'2026-11-28',to:'2026-12-11'});
  assert.deepEqual(resolveRange(7,null,'2026-12-11'),{from:'2026-12-05',to:'2026-12-11'});
  assert.deepEqual(resolveRange(null,'2026-12-20','2026-12-11'),{from:'2026-12-11',to:'2026-12-11'});
  assert.equal(todayIn('Asia/Shanghai',new Date('2026-12-11T16:30:00Z')),'2026-12-12');
  assert.equal(todayIn('Asia/Shanghai',new Date('2026-12-11T15:30:00Z')),'2026-12-11');
});

test('a manual source is refused and no derived value can enter a measured row',()=>{
  assert.throws(()=>assertDeviceSource('manual'));
  assert.throws(()=>assertDeviceSource('other_vendor'));
  assert.equal(assertDeviceSource('xiaomi_scale'),'xiaomi_scale');
  assert.deepEqual(deriveBodyValues(),[]);
  const rows=normalizeBodyRows([{epoch_s:1794347400,weight_kg:68.6,bmi:22.4}],[{time:1794347400,weight:68.6,bmi:22.4,body_fat_rate:18.3}]);
  // A derived figure carried by a row is never copied into the measured payload.
  rows[0].fat_mass_kg=12.5;
  const payload=toIngestBody(rows,'Asia/Shanghai');
  assert.ok(!('fat_mass_kg' in payload[0]));
  // And the guard itself refuses a payload that carries an unmeasured field.
  assert.throws(()=>assertMeasuredPayload({...payload[0],fat_mass_kg:12.5},MEASURED_KEYS),/unmeasured field/);
});

test('the Edge Function and the Mac bridge build the same payload',()=>{
  const epoch=Math.floor(Date.parse('2026-12-11T00:30:00+08:00')/1000);
  const raw={time:epoch,weight:68.6,bmi:22.4,body_fat_rate:18.3,skeletal_muscle_mass:31.8,muscle_mass:52.1,
    muscle_rate:44.5,bone_mass:3.1,visceral_fat:6,basal_metabolism:1520,body_score:88,whr:0.84,
    source_record_id:'rec-1',device_id:'scale-abc'};
  const bodyRows=normalizeBodyRows([{epoch_s:epoch,weight_kg:68.6,bmi:22.4}],[raw]);
  const dailyRows=normalizeDailyRows([{date:'2026-12-10',asleep_min:430,deep_min:90,light_min:300,rem_min:40,awake_min:12,avg_hr_bpm:null}],
    [{date:'2026-12-10',avg_bpm:70,max_bpm:120,min_bpm:50,resting_bpm:57}]);
  const fromTs={
    body:toIngestBody(bodyRows,'Asia/Shanghai'),
    daily:toIngestDaily(dailyRows),
    provenance:toProvenanceRows(bodyRows,dailyRows,'Asia/Shanghai'),
  };

  const python=execFileSync('python3',['-c',`
import json,sys
sys.path.insert(0,'scripts')
import xiaomi_sync_bridge as bridge
data=json.load(sys.stdin)
body,daily=bridge.build_ingest_payload(data,data['time_zone'])
print(json.dumps({'body':body,'daily':daily,'provenance':bridge.build_provenance_rows(data,data['time_zone'])}))
`],{cwd:root,input:JSON.stringify({
    time_zone:'Asia/Shanghai',
    to:'2026-12-11',
    body:[{measured_at:epoch,source:'xiaomi_scale',raw,weight_kg:68.6,bmi:22.4,body_fat_pct:18.3,
      skeletal_muscle_mass_kg:31.8,muscle_mass_kg:52.1,muscle_rate_pct:44.5,bone_mass_kg:3.1,
      visceral_fat_level:6,basal_metabolism_kcal:1520,body_score:88,whr:0.84,
      source_record_id:'rec-1',device:'scale-abc',device_id:'scale-abc'}],
    daily:[{summary_date:'2026-12-10',source:'xiaomi_band',sleep_minutes:430,sleep_deep_minutes:90,
      sleep_light_minutes:300,sleep_rem_minutes:40,sleep_awake_minutes:12,resting_hr_bpm:57}],
  }),encoding:'utf8'});

  assert.deepEqual(JSON.parse(python),fromTs);
  assert.equal(fromTs.body[0].measured_at,'2026-12-11T00:30:00+08:00');
  assert.equal(fromTs.body[0].time_precision,'exact');
  assert.equal(fromTs.body[0].source,'xiaomi_scale');
  assert.equal(fromTs.body[0].device_id,'scale-abc');
  assert.equal(fromTs.body[0].recorded_timezone,'Asia/Shanghai');
  assert.equal(fromTs.body[0].units.weight_kg,'kg');
  assert.ok(!('fat_mass_kg' in fromTs.body[0]));
  assert.equal(fromTs.provenance[0].row_key,'2026-12-11T00:30:00+08:00');
  assert.equal(fromTs.provenance[0].raw.body_fat_rate,18.3);
});

test('the SQL migration and the function carry no secret and keep the manual records safe',async()=>{
  const sql=await read('scripts/sql/xiaomi_health_cron.sql');
  assert.match(sql,/需要生产库变更，需管理员连接与备份后执行/);
  assert.match(sql,/create extension if not exists pg_cron;/);
  assert.match(sql,/create extension if not exists pg_net;/);
  assert.match(sql,/cron\.schedule\('easy-pro-xiaomi-health-sync-fire'/);
  assert.match(sql,/easy_private\.health_sync_cron_log/);
  assert.match(sql,/on conflict \(owner_id, kind, row_key\) do update/);
  assert.match(sql,/where public\.health_measurement_provenance\.source = excluded\.source;/);
  assert.match(sql,/check \(origin = 'derived'\)/);
  assert.match(sql,/revoke all on function public\.easy_v2_health_sync_state\(\)/);
  // The only create_secret examples are placeholders, never a literal secret.
  assert.doesNotMatch(sql,/create_secret\('(?!<)/);
  assert.doesNotMatch(sql,/service_role_key|sb_secret_/);

  const index=await read('supabase/functions/xiaomi-health-sync/index.ts');
  assert.match(index,/x-easy-sync-secret/);
  assert.match(index,/timingSafeEqual/);
  assert.match(index,/EASY_HEALTH_SYNC_SECRET/);
  assert.match(index,/public\.easy_v2_health_ingest/);
  assert.doesNotMatch(index,/console\.log\([^)]*session/);
  assert.doesNotMatch(index,/SUPABASE_SERVICE_ROLE_KEY/);

  const bridge=await read('scripts/xiaomi_sync_bridge.py');
  assert.match(bridge,/def device_source/);
  assert.match(bridge,/拒绝写入非授权设备来源/);
  assert.match(bridge,/def build_ingest_payload/);
  assert.doesNotMatch(bridge,/mock_xiaomi_token|70\.5/);
});
