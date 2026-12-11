-- Disposable schema for exercising scripts/sql/easy_v2_health.sql, never a migration.
create role health_ingest_he nologin;
create table public.health_body_measurements(
  owner_id uuid not null, measured_at timestamptz not null, time_precision text not null,
  source text not null, source_record_id text, device text, weight_kg numeric not null check(weight_kg>0),
  bmi numeric, body_fat_pct numeric, muscle_rate_pct numeric, muscle_mass_kg numeric,
  skeletal_muscle_mass_kg numeric, bone_mass_kg numeric, visceral_fat_level numeric,
  basal_metabolism_kcal integer, body_score numeric, whr numeric, updated_at timestamptz,
  unique(owner_id,measured_at)
);
create table public.health_daily_summary(
  owner_id uuid not null, summary_date date not null, source text not null,
  steps bigint, sleep_minutes integer, sleep_deep_minutes integer, sleep_light_minutes integer,
  sleep_rem_minutes integer, sleep_awake_minutes integer, sleep_score numeric, resting_hr_bpm numeric,
  updated_at timestamptz, unique(owner_id,summary_date)
);
create table public.health_sync_logs(
  run_id uuid primary key, owner_id uuid not null, source text not null, mode text not null,
  status text not null, body_rows integer, daily_rows integer, warning_count integer, finished_at timestamptz,
  unique(owner_id,run_id)
);
alter table public.health_body_measurements enable row level security;
alter table public.health_daily_summary enable row level security;
alter table public.health_sync_logs enable row level security;
revoke all on public.health_body_measurements,public.health_daily_summary,public.health_sync_logs
  from public,anon,authenticated,service_role;
