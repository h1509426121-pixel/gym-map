// Validate the actual migration with disposable data and real collector sessions.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const directory = await mkdtemp(join(tmpdir(), 'easy-pro-health-db-'));
const port = 54600 + Math.floor(Math.random() * 500);
const database = new EmbeddedPostgres({
  databaseDir: directory, host: '127.0.0.1', user: 'postgres', password: 'fixture-only', port,
  persistent: false, onLog: () => {}, onError: () => {},
});
const owners = [randomUUID(), randomUUID()];
const [own, other] = owners;
let admin, collector;
try {
  await database.initialise();
  await database.start();
  admin = database.getPgClient();
  await admin.connect();
  await admin.query(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE ROLE health_ingest_he LOGIN NOINHERIT PASSWORD 'fixture-only';
    CREATE SCHEMA auth;
    CREATE SCHEMA easy_private;
    CREATE TABLE easy_private.accounts(user_id uuid PRIMARY KEY, active boolean NOT NULL DEFAULT true);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE FUNCTION easy_private.is_active(id uuid) RETURNS boolean LANGUAGE SQL STABLE AS
      $$ SELECT EXISTS(SELECT 1 FROM easy_private.accounts WHERE user_id=id AND active) $$;
    CREATE FUNCTION easy_private.caller_ready() RETURNS boolean LANGUAGE SQL STABLE AS
      $$ SELECT easy_private.is_active(auth.uid()) $$;
    CREATE TABLE public.health_body_measurements(
      owner_id uuid NOT NULL, measured_at timestamptz NOT NULL, time_precision text, source text,
      source_record_id text, device text, weight_kg numeric NOT NULL CHECK (weight_kg>0),
      bmi numeric, body_fat_pct numeric, muscle_rate_pct numeric, muscle_mass_kg numeric,
      skeletal_muscle_mass_kg numeric, bone_mass_kg numeric, visceral_fat_level numeric,
      basal_metabolism_kcal integer, body_score numeric, whr numeric, updated_at timestamptz,
      UNIQUE(owner_id, measured_at));
    CREATE TABLE public.health_daily_summary(
      owner_id uuid NOT NULL, summary_date date NOT NULL, source text, steps bigint,
      sleep_minutes integer, sleep_deep_minutes integer, sleep_light_minutes integer,
      sleep_rem_minutes integer, sleep_awake_minutes integer, sleep_score numeric,
      resting_hr_bpm numeric, updated_at timestamptz, UNIQUE(owner_id, summary_date));
    CREATE TABLE public.health_sync_logs(
      run_id uuid PRIMARY KEY, owner_id uuid, source text, mode text, status text,
      body_rows int, daily_rows int, warning_count int, finished_at timestamptz);
    ALTER TABLE public.health_body_measurements ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.health_daily_summary ENABLE ROW LEVEL SECURITY;
  `);
  await admin.query(await readFile(new URL('../../scripts/sql/easy_v2_health.sql', import.meta.url), 'utf8'));
  await admin.query('INSERT INTO easy_private.accounts(user_id) VALUES ($1), ($2)', owners);
  await admin.query("INSERT INTO easy_private.health_ingest_map(db_role, owner_id) VALUES ('health_ingest_he', $1)", [own]);
  const Client = admin.constructor;
  collector = new Client({ host: '127.0.0.1', port, database: 'postgres', user: 'health_ingest_he', password: 'fixture-only' });
  await collector.connect();

  const date = '2026-01-16', measuredAt = `${date}T08:00:00Z`;
  const sample = { measured_at: measuredAt, weight_kg: 76, skeletal_muscle_mass_kg: 35 };
  const daily = { summary_date: date, resting_hr_bpm: 55, sleep_minutes: 420 };
  async function ingest(body, summaries = [], runId = randomUUID()){
    const {rows} = await collector.query('SELECT public.easy_v2_health_ingest($1::jsonb,$2::jsonb,$3::uuid) AS result',
      [JSON.stringify(body), JSON.stringify(summaries), runId]);
    return rows[0].result;
  }
  assert.equal((await ingest([sample], [daily])).owner_id, own);
  assert.equal((await ingest([{...sample, skeletal_muscle_mass_kg: null}], [daily])).status, 'success');
  const rows = await admin.query('SELECT owner_id, skeletal_muscle_mass_kg FROM public.health_body_measurements');
  assert.deepEqual(rows.rows, [{owner_id: own, skeletal_muscle_mass_kg: '35'}]);
  await assert.rejects(collector.query('SELECT * FROM easy_private.health_ingest_map'), {code:'42501'});
  await assert.rejects(collector.query('DELETE FROM public.health_body_measurements'), {code:'42501'});
  await admin.query("INSERT INTO public.health_body_measurements(owner_id,measured_at,source,weight_kg) VALUES($1,$2,'manual',78)", [own,`${date}T10:00:00Z`]);
  const conflict = await ingest([{...sample, measured_at:`${date}T10:00:00Z`, weight_kg:62}]);
  assert.equal(conflict.conflicts, 1);
  assert.equal((await admin.query("SELECT weight_kg FROM public.health_body_measurements WHERE source='manual'")).rows[0].weight_kg, '78');
  const partial = await ingest([sample,{...sample, measured_at:`${date}T11:00:00Z`, bmi:'unsupported'}]);
  assert.equal(partial.skipped, 1);
  assert.equal(partial.status, 'partial');
  const foreignRun = randomUUID();
  await admin.query('INSERT INTO public.health_sync_logs(run_id,owner_id) VALUES ($1,$2)',[foreignRun,other]);
  await assert.rejects(ingest([{...sample,measured_at:`${date}T12:00:00Z`}], [], foreignRun), {code:'42501'});
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM public.health_body_measurements')).rows[0].n, 2);

  async function readAs(owner){
    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE authenticated');
      await admin.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[owner]);
      const {rows} = await admin.query('SELECT public.easy_v2_health_read($1,$1,10) AS result',[date]);
      return rows[0].result;
    } finally { await admin.query('ROLLBACK'); }
  }
  assert.equal((await readAs(own)).body_measurements.length, 2);
  assert.deepEqual((await readAs(other)).body_measurements, []);
  await admin.query('UPDATE easy_private.accounts SET active=false WHERE user_id=$1',[own]);
  await assert.rejects(readAs(own), {code:'42501'});
  await assert.rejects(ingest([sample]), {code:'42501'});
  console.log('Deployable health SQL: limited collector, replay, null preservation, manual-source conflict, partial rows, rollback and account read isolation passed.');
} finally {
  await collector?.end();
  await admin?.end();
  await database.stop().catch(() => {});
  await rm(directory, {recursive:true,force:true});
}
