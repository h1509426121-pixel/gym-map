// Isolated verification of scripts/sql/xiaomi_health_cron.sql against a disposable
// PostgreSQL: the migration section and the cron logic are really executed, with
// stubs for Supabase Vault and for the pieces of easy_v2_health.sql that are not
// part of this change. pg_cron and pg_net are not available here, so the schedule
// statements and the HTTP call itself are not exercised; everything else is.
// No production project is contacted.
//
//   node tests/isolated/health-sync-sql.db.mjs
import EmbeddedPostgres from 'embedded-postgres';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=join(fileURLToPath(new URL('.',import.meta.url)),'..','..');
const DIR=await mkdtemp(join(tmpdir(),'easy-pro-health-sync-db-'));
// Postgres refuses to run as root; embedded-postgres can create a user for that case only.
const createPostgresUser=typeof process.getuid==='function'&&process.getuid()===0;
const db=new EmbeddedPostgres({databaseDir:DIR,user:'postgres',password:'postgres',port:54400+Math.floor(Math.random()*500),persistent:false,createPostgresUser,onLog:()=>{},onError:()=>{}});
let client,failed=0;
const check=(n,ok,d='')=>{console.log((ok?'PASS  ':'FAIL  ')+n+(ok?'':' :: '+d));if(!ok)failed++;};
const ACCOUNT='00000000-0000-4000-8000-000000000001',OWNER='00000000-0000-4000-8000-000000000007';
const RUN='11111111-1111-4111-8111-111111111111';

const section=(sql,name)=>{
  const parts=sql.split(/^-- @section: /m);
  const found=parts.find(part=>part.startsWith(name));
  if(!found)throw new Error('missing section '+name);
  return found.replace(/^\S+\s*\n/,'');
};
const withoutExtensions=(sql)=>sql.split('\n').filter(line=>!/^create extension/i.test(line.trim())).join('\n');

try{
  await db.initialise();await db.start();
  client=db.getPgClient();await client.connect();

  // tests/isolated/sql/health-device.sql revokes from the Supabase roles.
  await client.query('create role anon nologin; create role authenticated nologin; create role service_role nologin;');
  await client.query(await readFile(join(root,'tests/isolated/sql/health-device.sql'),'utf8'));
  await client.query(`
    create schema easy_private; create schema auth; create schema vault;
    create table easy_private.accounts(user_id uuid primary key, active boolean not null default true);
    create function easy_private.is_active(p_user uuid) returns boolean language sql stable as $$
      select coalesce((select active from easy_private.accounts where user_id=p_user), false) $$;
    create function easy_private.caller_ready() returns boolean language sql stable as $$ select true $$;
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    -- Supabase Vault stand-in: the same names the migration uses.
    create table vault.secrets(id uuid primary key default gen_random_uuid(), name text unique not null,
      description text, secret text not null, created_at timestamptz not null default now(),
      updated_at timestamptz not null default now());
    create view vault.decrypted_secrets as
      select id, name, description, secret as decrypted_secret, created_at, updated_at from vault.secrets;
    create function vault.create_secret(new_secret text, new_name text default null, new_description text default null)
      returns uuid language sql as $$
      insert into vault.secrets(name, description, secret) values (new_name, new_description, new_secret) returning id $$;
    create function vault.update_secret(secret_id uuid, new_secret text, new_name text default null,
      new_description text default null) returns void language sql as $$
      update vault.secrets set secret=new_secret, name=coalesce(new_name,name),
        description=coalesce(new_description,description), updated_at=now() where id=secret_id $$;
  `);

  // The write contract this change builds on, applied as written.
  await client.query(await readFile(join(root,'scripts/sql/easy_v2_health.sql'),'utf8'));
  // The administrator's mapping exists before this migration, so its grants reach the role.
  await client.query(`
    insert into easy_private.accounts(user_id) values ('${ACCOUNT}');
    insert into easy_private.health_ingest_map(db_role, owner_id) values ('health_ingest_he','${ACCOUNT}');
    insert into easy_private.health_device_access(user_id, health_owner_id) values ('${ACCOUNT}','${OWNER}');
  `);

  const sql=await readFile(join(root,'scripts/sql/xiaomi_health_cron.sql'),'utf8');
  await client.query(withoutExtensions(section(sql,'migration')));
  const cronSection=withoutExtensions(section(sql,'cron'))
    .split('-- Replace any previous schedule')[0];
  await client.query(cronSection);
  check('the migration and the cron section apply',true);

  await client.query(`
    insert into easy_private.health_sync_credentials(owner_id, credential_ref) values ('${OWNER}','easy_xiaomi_session_he');
    insert into easy_private.health_sync_devices(owner_id, source, device_label) values
      ('${OWNER}','xiaomi_scale','小米体脂秤'),('${OWNER}','xiaomi_band','小米手环');
    select vault.create_secret('{"user_id":"u","c_user_id":"c","service_token":"t","ssecurity":"s","region":"cn","created_at":"2026-12-01T00:00:00Z","pass_token":"p"}',
      'easy_xiaomi_session_he','test session');
  `);

  const asCollector=async(fn)=>{
    await client.query('begin');
    await client.query('set local session authorization health_ingest_he');
    try{const r=await fn();await client.query('commit');return r;}
    catch(e){await client.query('rollback');throw e;}
  };
  const call=async(fn,args)=>{
    const placeholders=args.map((_,i)=>`$${i+1}`).join(',');
    const r=await client.query(`select ${fn}(${placeholders}) as r`,args);
    return r.rows[0].r;
  };

  // ---- state, credential, ingest, provenance, cursor
  const state=await asCollector(()=>call('public.easy_v2_health_sync_state',[]));
  check('the state carries the owner, the credential reference and both device bindings',
    state.ok===true&&state.owner_id===OWNER&&state.credential_ref==='easy_xiaomi_session_he'
    &&state.time_zone==='Asia/Shanghai'&&state.credential_enabled===true
    &&state.devices.map(d=>d.source).join(',')==='xiaomi_band,xiaomi_scale'
    &&Object.keys(state.cursors).length===0,JSON.stringify(state));

  const session=await asCollector(()=>call('public.easy_v2_health_sync_credential_read',[]));
  check('the stored session is read from Vault for this owner only',
    session.service_token==='t'&&session.pass_token==='p',JSON.stringify(session));

  const body=[{measured_at:'2026-12-11T00:30:00+08:00',time_precision:'exact',source:'xiaomi_scale',
    source_record_id:'rec-1',device:'scale-abc',device_id:'scale-abc',recorded_timezone:'Asia/Shanghai',
    units:{weight_kg:'kg',body_fat_pct:'%'},weight_kg:68.6,bmi:22.4,body_fat_pct:18.3}];
  const daily=[{summary_date:'2026-12-10',source:'xiaomi_band',sleep_minutes:430,resting_hr_bpm:57}];
  const ingest=await asCollector(()=>call('public.easy_v2_health_ingest',[JSON.stringify(body),JSON.stringify(daily),RUN]));
  check('the existing ingest contract accepts the payload',ingest.ok===true&&ingest.status==='success'
    &&ingest.body_rows===1&&ingest.daily_rows===1,JSON.stringify(ingest));

  const provenance=[{kind:'body',row_key:'2026-12-11T00:30:00+08:00',source:'xiaomi_scale',source_record_id:'rec-1',
    device:'scale-abc',device_id:'scale-abc',recorded_timezone:'Asia/Shanghai',units:{weight_kg:'kg'},
    raw:{time:1,weight:68.6,body_fat_rate:18.3}}];
  const first=await asCollector(()=>call('public.easy_v2_health_provenance_upsert',[JSON.stringify(provenance)]));
  const again=await asCollector(()=>call('public.easy_v2_health_provenance_upsert',[JSON.stringify(provenance)]));
  const stored=await client.query('select device_id, recorded_timezone, units->>\'weight_kg\' as unit, raw->>\'body_fat_rate\' as raw_fat from public.health_measurement_provenance');
  check('provenance keeps device id, recorded zone, unit and the untouched source row',
    first.written===1&&again.written===1&&stored.rowCount===1&&stored.rows[0].device_id==='scale-abc'
    &&stored.rows[0].recorded_timezone==='Asia/Shanghai'&&stored.rows[0].unit==='kg'&&stored.rows[0].raw_fat==='18.3',
    JSON.stringify({first,again,rows:stored.rows}));

  const manual=await asCollector(()=>call('public.easy_v2_health_provenance_upsert',
    [JSON.stringify([{kind:'body',row_key:'2026-12-12T00:30:00+08:00',source:'manual'}])]));
  check('a provenance row of another source is refused',manual.written===0&&manual.skipped===1,JSON.stringify(manual));

  // ---- a manual measurement is never overwritten by a device row
  await client.query(`insert into public.health_body_measurements(owner_id,measured_at,time_precision,source,weight_kg)
    values('${OWNER}','2026-12-12T00:30:00+08:00','exact','manual',70)`);
  const clash=await asCollector(()=>call('public.easy_v2_health_ingest',
    [JSON.stringify([{measured_at:'2026-12-12T00:30:00+08:00',time_precision:'exact',source:'xiaomi_scale',weight_kg:99}]),'[]',RUN]));
  const kept=await client.query("select source, weight_kg from public.health_body_measurements where measured_at='2026-12-12T00:30:00+08:00'");
  check('a device row never overwrites a manual record',clash.conflicts===1&&kept.rows[0].source==='manual'
    &&Number(kept.rows[0].weight_kg)===70,JSON.stringify({clash,kept:kept.rows}));

  // ---- watermark
  const advanced=await asCollector(()=>call('public.easy_v2_health_sync_cursor_advance',['xiaomi_scale','2026-12-11',RUN,'success']));
  const partial=await asCollector(()=>call('public.easy_v2_health_sync_cursor_advance',['xiaomi_scale','2026-12-12',RUN,'partial']));
  check('only a confirmed run advances the watermark',
    advanced.last_success_date==='2026-12-11'&&partial.last_success_date==='2026-12-11',JSON.stringify({advanced,partial}));
  const afterState=await asCollector(()=>call('public.easy_v2_health_sync_state',[]));
  check('the state reports the watermark per source',
    afterState.cursors.xiaomi_scale.last_success_date==='2026-12-11'
    &&afterState.cursors.xiaomi_scale.last_status==='partial',JSON.stringify(afterState.cursors));

  // ---- derived values stay apart from measured fields
  const derived=await asCollector(()=>call('public.easy_v2_health_derived_upsert',[JSON.stringify([
    {measured_at:'2026-12-11T00:30:00+08:00',metric:'weight_kg',value:68.6,unit:'kg',basis:'x',source:'xiaomi_scale'},
    {measured_at:'2026-12-11T00:30:00+08:00',metric:'fat_mass_estimate',value:12.5,unit:'kg',
     basis:'weight_kg*body_fat_pct/100',inputs:{weight_kg:68.6,body_fat_pct:18.3},source:'xiaomi_scale'},
  ])]));
  const derivedRows=await client.query('select metric, origin from public.health_derived_values');
  check('a derived figure can never take the name of a measured column',
    derived.written===1&&derived.skipped===1&&derivedRows.rowCount===1
    &&derivedRows.rows[0].metric==='fat_mass_estimate'&&derivedRows.rows[0].origin==='derived',
    JSON.stringify({derived,rows:derivedRows.rows}));

  // ---- nobody else may call the contract
  const denied=await (async()=>{
    await client.query('begin');await client.query('set local session authorization anon');
    try{await client.query('select public.easy_v2_health_sync_state()');await client.query('rollback');return null;}
    catch(e){await client.query('rollback');return e.message;}
  })();
  check('a role without the grant cannot read the sync state',denied!==null,denied??'allowed');

  const disabled=await (async()=>{
    await client.query("update easy_private.health_sync_credentials set enabled=false");
    try{await asCollector(()=>call('public.easy_v2_health_sync_credential_read',[]));return null;}
    catch(e){return e.message;}
    finally{await client.query("update easy_private.health_sync_credentials set enabled=true");}
  })();
  check('a disabled credential is refused before any Xiaomi request',disabled!==null&&/NO_CREDENTIAL/.test(disabled),disabled??'allowed');

  // ---- cron logic (without pg_cron / pg_net)
  const fire=async(force)=>{
    const r=await client.query('select easy_private.health_sync_cron_fire($1) as id',[force]);
    return r.rows[0].id;
  };
  check('the cron job does nothing while it is disabled',(await fire(false))===null);
  await client.query("update easy_private.health_sync_cron_config set value='true' where key='enabled'");
  check('an unconfigured job is logged and sends nothing',(await fire(false))===null
    &&(await client.query("select count(*) as c from easy_private.health_sync_cron_log where error='CRON_NOT_CONFIGURED'")).rows[0].c==='1');
  await client.query("update easy_private.health_sync_cron_config set value='https://example.invalid' where key='project_url'");
  await client.query("select vault.create_secret('shared-secret','easy_health_sync_cron_secret','cron')");
  // The backoff of the logged attempt is cleared so the run reaches the transport.
  await client.query('delete from easy_private.health_sync_cron_log');
  const missing=await (async()=>{try{await fire(true);return null;}catch(e){return e.message;}})();
  check('without pg_net the job stops before sending',missing!==null&&/PG_NET_MISSING/.test(missing),missing??'sent');
  await client.query("insert into easy_private.health_sync_cron_log(attempt, ok, finished_at) values (1,true,now())");
  check('a fresh success holds the next run back',(await fire(false))===null);
  check('harvesting without pg_net does nothing',(await client.query('select easy_private.health_sync_cron_harvest() as n')).rows[0].n===0);
}catch(error){
  failed++;
  console.log('FAIL  suite aborted :: '+(error?.stack||JSON.stringify(error)||String(error)));
}finally{
  try{if(client)await client.end();}catch{}
  try{if(db)await db.stop();}catch{}
  await rm(DIR,{recursive:true,force:true}).catch(()=>{});
}
console.log(failed?`\n${failed} check(s) failed`:'\nall health sync SQL checks passed');
if(failed)process.exitCode=1;
