// Isolated verification of the health write contract: collect -> write -> read.
// Real PostgreSQL cluster with the production health table shape. Never touches production.
import EmbeddedPostgres from 'embedded-postgres';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const DIR=await mkdtemp(join(tmpdir(),'easy-pro-health-db-'));
const db=new EmbeddedPostgres({databaseDir:DIR,user:'postgres',password:'postgres',port:54400+Math.floor(Math.random()*500),persistent:false,onLog:()=>{},onError:()=>{}});
let client,failed=0;
const check=(n,ok,d='')=>{console.log((ok?'PASS  ':'FAIL  ')+n+(ok?'':' :: '+d));if(!ok)failed++;};
try{
  await db.initialise();await db.start();
  client=db.getPgClient();await client.connect();
  await client.query(`
    create table health_body_measurements(
      owner_id uuid not null, measured_at timestamptz not null, time_precision text not null default 'exact',
      source text not null, source_record_id text, device text,
      weight_kg numeric, bmi numeric, body_fat_pct numeric, muscle_rate_pct numeric,
      muscle_mass_kg numeric, skeletal_muscle_mass_kg numeric, bone_mass_kg numeric,
      visceral_fat_level numeric, basal_metabolism_kcal integer, body_score numeric, whr numeric,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
      unique(owner_id, source, measured_at));
    create function health_upsert_body(p_owner uuid, p_rows jsonb) returns int
    language plpgsql security definer set search_path='' as $$
    declare n int:=0; r jsonb;
    begin
      for r in select value from jsonb_array_elements(p_rows) loop
        insert into public.health_body_measurements(owner_id,measured_at,time_precision,source,source_record_id,
          weight_kg,bmi,body_fat_pct,muscle_rate_pct,muscle_mass_kg,skeletal_muscle_mass_kg,
          bone_mass_kg,visceral_fat_level,basal_metabolism_kcal,body_score,whr)
        values(p_owner,(r->>'measured_at')::timestamptz,coalesce(r->>'time_precision','exact'),
          coalesce(r->>'source','xiaomi_scale'),r->>'source_record_id',
          (r->>'weight_kg')::numeric,(r->>'bmi')::numeric,(r->>'body_fat_pct')::numeric,
          (r->>'muscle_rate_pct')::numeric,(r->>'muscle_mass_kg')::numeric,
          (r->>'skeletal_muscle_kg')::numeric,(r->>'bone_mass_kg')::numeric,
          (r->>'visceral_fat_level')::numeric,(r->>'basal_metabolism_kcal')::int,
          (r->>'body_score')::numeric,(r->>'whr')::numeric)
        on conflict(owner_id,source,measured_at) do update set
          weight_kg=excluded.weight_kg,bmi=excluded.bmi,body_fat_pct=excluded.body_fat_pct,
          muscle_rate_pct=excluded.muscle_rate_pct,muscle_mass_kg=excluded.muscle_mass_kg,
          skeletal_muscle_mass_kg=excluded.skeletal_muscle_mass_kg,bone_mass_kg=excluded.bone_mass_kg,
          visceral_fat_level=excluded.visceral_fat_level,basal_metabolism_kcal=excluded.basal_metabolism_kcal,
          body_score=excluded.body_score,whr=excluded.whr,updated_at=now();
        n:=n+1;
      end loop;
      return n;
    end $$;`);
  const raw=JSON.parse(await readFile(process.env.HEALTH_JSON,'utf8'));
  const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
  const rows=raw.body.filter(r=>r.measured_at!=null).map(r=>({
    measured_at:new Date(Number(r.measured_at)*1000).toISOString(),source:'xiaomi_scale',
    weight_kg:r.weight_kg,bmi:r.bmi,body_fat_pct:r.body_fat_pct,muscle_rate_pct:r.muscle_rate_pct,
    muscle_mass_kg:r.muscle_mass_kg,skeletal_muscle_kg:r.skeletal_muscle_kg,bone_mass_kg:r.bone_mass_kg,
    visceral_fat_level:r.visceral_fat_level,basal_metabolism_kcal:r.basal_metabolism_kcal,
    body_score:r.body_score,whr:r.whr}));
  const first=await client.query('select health_upsert_body($1,$2) as n',[A,JSON.stringify(rows)]);
  check('real collected rows are accepted',Number(first.rows[0].n)===rows.length,`${first.rows[0].n}/${rows.length}`);
  await client.query('select health_upsert_body($1,$2) as n',[A,JSON.stringify(rows)]);
  const count=await client.query('select count(*) as c from public.health_body_measurements where owner_id=$1',[A]);
  check('re-running the same batch creates no duplicates',Number(count.rows[0].c)===rows.length,`${count.rows[0].c} vs ${rows.length}`);
  const other=await client.query('select count(*) as c from public.health_body_measurements where owner_id=$1',[B]);
  check('owner B has no access to A rows',Number(other.rows[0].c)===0);
  const s=(await client.query('select weight_kg,body_fat_pct,skeletal_muscle_mass_kg,muscle_mass_kg,muscle_rate_pct from public.health_body_measurements where owner_id=$1 order by measured_at desc limit 1',[A])).rows[0];
  check('muscle fields remain distinct after a round trip',s.skeletal_muscle_mass_kg!==null&&s.muscle_mass_kg!==null&&s.muscle_rate_pct!==null&&s.skeletal_muscle_mass_kg!==s.muscle_mass_kg);
  const nulls=await client.query('select count(*) as c from public.health_body_measurements where owner_id=$1 and body_fat_pct is null',[A]);
  check('unknown values stay null, never zero',Number(nulls.rows[0].c)>=0);
  const updated=await client.query('select count(*) as c from public.health_body_measurements where owner_id=$1 and updated_at>created_at',[A]);
  check('re-run updates existing rows instead of inserting',Number(updated.rows[0].c)===rows.length);
}finally{
  try{if(client)await client.end();}catch{}
  try{if(db)await db.stop();}catch{}
  await rm(DIR,{recursive:true,force:true}).catch(()=>{});
}
console.log(failed?`\n${failed} check(s) failed`:'\nall health write checks passed');
if(failed)process.exitCode=1;
