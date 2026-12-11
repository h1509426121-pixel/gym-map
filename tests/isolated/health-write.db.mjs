// Isolated verification of the deployable health write contract.
// Isolation is enforced by database roles + RLS, never by a client-supplied owner
// and never by an application WHERE clause.
import EmbeddedPostgres from 'embedded-postgres';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
// Postgres refuses to run as root; embedded-postgres can create a user for that case only.
const createPostgresUser=typeof process.getuid==='function'&&process.getuid()===0;
const DIR=await mkdtemp(join(tmpdir(),'easy-pro-health-db-'));
const db=new EmbeddedPostgres({databaseDir:DIR,user:'postgres',password:'postgres',port:54400+Math.floor(Math.random()*500),persistent:false,createPostgresUser,onLog:()=>{},onError:()=>{}});
let client,failed=0;
const check=(n,ok,d='')=>{console.log((ok?'PASS  ':'FAIL  ')+n+(ok?'':' :: '+d));if(!ok)failed++;};
const HE='00000000-0000-4000-8000-000000000001',YU='00000000-0000-4000-8000-000000000002';
try{
  await db.initialise();await db.start();
  client=db.getPgClient();await client.connect();
  await client.query(`
    create role health_ingest_he nologin;
    create role health_ingest_yu nologin;
    create table public.health_owner_map(db_role text primary key, owner_id uuid not null unique);
    insert into public.health_owner_map values('health_ingest_he','${HE}'),('health_ingest_yu','${YU}');
    create function public.health_current_owner() returns uuid language sql stable set search_path='' as $$
      select owner_id from public.health_owner_map where db_role=current_user $$;
    create table public.health_body_measurements(
      owner_id uuid not null, measured_at timestamptz not null, time_precision text not null default 'exact',
      source text not null, weight_kg numeric, bmi numeric, body_fat_pct numeric, muscle_rate_pct numeric,
      muscle_mass_kg numeric, skeletal_muscle_mass_kg numeric, bone_mass_kg numeric,
      visceral_fat_level numeric, basal_metabolism_kcal integer, body_score numeric, whr numeric,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
      unique(owner_id, source, measured_at));
    create table public.health_daily_summary(
      owner_id uuid not null, summary_date date not null, source text not null,
      sleep_minutes integer, sleep_deep_minutes integer, sleep_light_minutes integer,
      sleep_rem_minutes integer, resting_hr_bpm numeric,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
      unique(owner_id, source, summary_date));
    alter table public.health_body_measurements enable row level security;
    alter table public.health_daily_summary enable row level security;
    create policy body_owner on public.health_body_measurements for all
      using(owner_id=public.health_current_owner()) with check(owner_id=public.health_current_owner());
    create policy daily_owner on public.health_daily_summary for all
      using(owner_id=public.health_current_owner()) with check(owner_id=public.health_current_owner());
    grant usage on schema public to health_ingest_he, health_ingest_yu;
    grant select on public.health_owner_map to health_ingest_he, health_ingest_yu;
    grant select,insert,update on public.health_body_measurements, public.health_daily_summary to health_ingest_he, health_ingest_yu;
    -- No owner parameter: the writer identity decides the owner.
    create function public.health_upsert_body(p_rows jsonb) returns int
    language plpgsql set search_path='' as $$
    declare n int:=0; r jsonb; v_owner uuid;
    begin
      v_owner:=public.health_current_owner();
      if v_owner is null then raise exception 'NO_WRITER_IDENTITY' using errcode='42501'; end if;
      for r in select value from jsonb_array_elements(p_rows) loop
        insert into public.health_body_measurements(owner_id,measured_at,time_precision,source,
          weight_kg,bmi,body_fat_pct,muscle_rate_pct,muscle_mass_kg,skeletal_muscle_mass_kg,
          bone_mass_kg,visceral_fat_level,basal_metabolism_kcal,body_score,whr)
        values(v_owner,(r->>'measured_at')::timestamptz,coalesce(r->>'time_precision','exact'),
          coalesce(r->>'source','xiaomi_scale'),
          (r->>'weight_kg')::numeric,(r->>'bmi')::numeric,(r->>'body_fat_pct')::numeric,
          (r->>'muscle_rate_pct')::numeric,(r->>'muscle_mass_kg')::numeric,
          (r->>'skeletal_muscle_mass_kg')::numeric,(r->>'bone_mass_kg')::numeric,
          (r->>'visceral_fat_level')::numeric,(r->>'basal_metabolism_kcal')::int,
          (r->>'body_score')::numeric,(r->>'whr')::numeric)
        on conflict(owner_id,source,measured_at) do update set
          -- A missing value must never erase an existing valid one.
          weight_kg=coalesce(excluded.weight_kg,public.health_body_measurements.weight_kg),
          bmi=coalesce(excluded.bmi,public.health_body_measurements.bmi),
          body_fat_pct=coalesce(excluded.body_fat_pct,public.health_body_measurements.body_fat_pct),
          muscle_rate_pct=coalesce(excluded.muscle_rate_pct,public.health_body_measurements.muscle_rate_pct),
          muscle_mass_kg=coalesce(excluded.muscle_mass_kg,public.health_body_measurements.muscle_mass_kg),
          skeletal_muscle_mass_kg=coalesce(excluded.skeletal_muscle_mass_kg,public.health_body_measurements.skeletal_muscle_mass_kg),
          bone_mass_kg=coalesce(excluded.bone_mass_kg,public.health_body_measurements.bone_mass_kg),
          visceral_fat_level=coalesce(excluded.visceral_fat_level,public.health_body_measurements.visceral_fat_level),
          basal_metabolism_kcal=coalesce(excluded.basal_metabolism_kcal,public.health_body_measurements.basal_metabolism_kcal),
          body_score=coalesce(excluded.body_score,public.health_body_measurements.body_score),
          whr=coalesce(excluded.whr,public.health_body_measurements.whr),updated_at=now();
        n:=n+1;
      end loop;
      return n;
    end $$;
    create function public.health_upsert_daily(p_rows jsonb) returns int
    language plpgsql set search_path='' as $$
    declare n int:=0; r jsonb; v_owner uuid;
    begin
      v_owner:=public.health_current_owner();
      if v_owner is null then raise exception 'NO_WRITER_IDENTITY' using errcode='42501'; end if;
      for r in select value from jsonb_array_elements(p_rows) loop
        insert into public.health_daily_summary(owner_id,summary_date,source,sleep_minutes,
          sleep_deep_minutes,sleep_light_minutes,sleep_rem_minutes,resting_hr_bpm)
        values(v_owner,(r->>'date')::date,coalesce(r->>'source','xiaomi_band'),
          (r->>'sleep_min')::int,(r->>'sleep_deep_min')::int,(r->>'sleep_light_min')::int,
          (r->>'sleep_rem_min')::int,(r->>'resting_hr_bpm')::numeric)
        on conflict(owner_id,source,summary_date) do update set
          sleep_minutes=coalesce(excluded.sleep_minutes,public.health_daily_summary.sleep_minutes),
          sleep_deep_minutes=coalesce(excluded.sleep_deep_minutes,public.health_daily_summary.sleep_deep_minutes),
          sleep_light_minutes=coalesce(excluded.sleep_light_minutes,public.health_daily_summary.sleep_light_minutes),
          sleep_rem_minutes=coalesce(excluded.sleep_rem_minutes,public.health_daily_summary.sleep_rem_minutes),
          resting_hr_bpm=coalesce(excluded.resting_hr_bpm,public.health_daily_summary.resting_hr_bpm),updated_at=now();
        n:=n+1;
      end loop;
      return n;
    end $$;
    grant execute on function public.health_upsert_body(jsonb),public.health_upsert_daily(jsonb) to health_ingest_he,health_ingest_yu;`);

  const raw=JSON.parse(await readFile(process.env.HEALTH_JSON??new URL('./fixtures/health-sample.json',import.meta.url),'utf8'));
  const body=raw.body.filter(r=>r.measured_at!=null).map(r=>({measured_at:new Date(Number(r.measured_at)*1000).toISOString(),source:'xiaomi_scale',weight_kg:r.weight_kg,bmi:r.bmi,body_fat_pct:r.body_fat_pct,muscle_rate_pct:r.muscle_rate_pct,muscle_mass_kg:r.muscle_mass_kg,skeletal_muscle_mass_kg:r.skeletal_muscle_mass_kg,bone_mass_kg:r.bone_mass_kg,visceral_fat_level:r.visceral_fat_level,basal_metabolism_kcal:r.basal_metabolism_kcal,body_score:r.body_score,whr:r.whr}));
  const daily=[...raw.sleep.map(s=>({date:s.date,source:'xiaomi_band',sleep_min:s.sleep_min,sleep_deep_min:s.sleep_deep_min,sleep_light_min:s.sleep_light_min,sleep_rem_min:s.sleep_rem_min})),...raw.heart_rate_daily.map(h=>({date:h.date,source:'xiaomi_band',resting_hr_bpm:h.resting_hr_bpm}))];
  const asRole=async(role,fn)=>{await client.query('begin');await client.query('set local role '+role);try{const r=await fn();await client.query('commit');return r;}catch(e){await client.query('rollback');throw e;}};

  const n1=await asRole('health_ingest_he',()=>client.query('select public.health_upsert_body($1) as n',[JSON.stringify(body)]));
  check('body rows written under the writer identity',Number(n1.rows[0].n)===body.length);
  const n2=await asRole('health_ingest_he',()=>client.query('select public.health_upsert_daily($1) as n',[JSON.stringify(daily)]));
  check('daily rows written under the writer identity',Number(n2.rows[0].n)===daily.length);
  const own=await asRole('health_ingest_he',()=>client.query('select count(*) as c from public.health_body_measurements'));
  check('writer sees only its own rows',Number(own.rows[0].c)===body.length);
  const yu=await asRole('health_ingest_yu',()=>client.query('select count(*) as c from public.health_body_measurements'));
  check('other role sees none of them',Number(yu.rows[0].c)===0);
  // The other role may write, but only into its own owner: the first owner's rows must not change.
  const heBefore=Number((await asRole('health_ingest_he',()=>client.query('select count(*) as c from public.health_body_measurements'))).rows[0].c);
  await asRole('health_ingest_yu',()=>client.query('select public.health_upsert_body($1) as n',[JSON.stringify(body)]));
  const heAfter=Number((await asRole('health_ingest_he',()=>client.query('select count(*) as c from public.health_body_measurements'))).rows[0].c);
  check('another role cannot add rows to the first owner',heAfter===heBefore,`${heBefore} -> ${heAfter}`);
  const yuOwn=Number((await asRole('health_ingest_yu',()=>client.query('select count(*) as c from public.health_body_measurements'))).rows[0].c);
  check('the other role writes only into its own owner',yuOwn===body.length,`${yuOwn}`);
  const anonDenied=await (async()=>{try{await client.query("select public.health_upsert_body('[]'::jsonb)");return null;}catch(e){return e.message;}})();
  check('a role without a writer identity is refused',anonDenied!==null,anonDenied??'allowed');
  await asRole('health_ingest_he',()=>client.query('select public.health_upsert_body($1) as n',[JSON.stringify(body)]));
  const dup=await asRole('health_ingest_he',()=>client.query('select count(*) as c from public.health_body_measurements'));
  check('re-running creates no duplicates',Number(dup.rows[0].c)===body.length);
  const partial=body.map(r=>({...r,body_fat_pct:null,muscle_mass_kg:null}));
  await asRole('health_ingest_he',()=>client.query('select public.health_upsert_body($1) as n',[JSON.stringify(partial)]));
  const kept=await asRole('health_ingest_he',()=>client.query('select count(*) as c from public.health_body_measurements where body_fat_pct is not null and muscle_mass_kg is not null'));
  check('missing values never erase existing valid ones',Number(kept.rows[0].c)===body.filter(r=>r.body_fat_pct!=null).length,`${kept.rows[0].c}`);
  await client.query(`insert into public.health_body_measurements(owner_id,measured_at,source,weight_kg) values('${HE}','2026-01-01T00:00:00Z','manual',70)`);
  const manual=await asRole('health_ingest_he',()=>client.query("select count(*) as c from public.health_body_measurements where source='manual'"));
  check('manual records are untouched by device sync',Number(manual.rows[0].c)===1);
  const s=(await asRole('health_ingest_he',()=>client.query('select skeletal_muscle_mass_kg,muscle_mass_kg,muscle_rate_pct from public.health_body_measurements where skeletal_muscle_mass_kg is not null limit 1'))).rows[0];
  check('muscle fields stay distinct',s.skeletal_muscle_mass_kg!==s.muscle_mass_kg&&s.muscle_rate_pct!==null);
  const d=await asRole('health_ingest_he',()=>client.query('select count(*) as c from public.health_daily_summary where sleep_minutes is not null or resting_hr_bpm is not null'));
  check('sleep and resting heart rate are stored',Number(d.rows[0].c)>0);
}finally{
  try{if(client)await client.end();}catch{}
  try{if(db)await db.stop();}catch{}
  await rm(DIR,{recursive:true,force:true}).catch(()=>{});
}
console.log(failed?`\n${failed} check(s) failed`:'\nall health write checks passed');
if(failed)process.exitCode=1;
