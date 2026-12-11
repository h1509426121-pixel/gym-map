-- Easy Pro: unified-account health read/ingest. PROPOSAL — not applied to production.
-- Production facts used here (verified read-only 2026-12-10):
--   health_body_measurements UNIQUE (owner_id, measured_at); weight_kg NOT NULL, CHECK > 0
--   health_daily_summary    UNIQUE (owner_id, summary_date)
--   health_sync_logs        PK (run_id), UNIQUE (owner_id, run_id)
--   auth.users / easy_private.accounts are empty: no real account UUID exists yet.
begin;

-- Reviewed, explicit link to the owner of the existing device dataset. No
-- mapping is seeded here: Auth, training profile and historical owner IDs
-- are independent, and two accounts cannot share a health dataset.
create table if not exists easy_private.health_device_access(
  user_id uuid primary key references easy_private.accounts(user_id),
  health_owner_id uuid not null unique
);
alter table easy_private.health_device_access enable row level security;
revoke all on table easy_private.health_device_access from public, anon, authenticated, service_role;

-- Background collector identity -> owner. The FK guarantees the owner is a real account,
-- so nothing can be written for an account that does not exist.
create table if not exists easy_private.health_ingest_map(
  db_role text primary key,
  owner_id uuid not null references easy_private.accounts(user_id),
  created_at timestamptz not null default now()
);
alter table easy_private.health_ingest_map enable row level security;
revoke all on table easy_private.health_ingest_map from public, anon, authenticated, service_role;

create or replace function easy_private.health_ingest_owner() returns uuid
language sql stable set search_path='' as $$
  select owner_id from easy_private.health_ingest_map where db_role = session_user
$$;

-- Ingest: the owner comes from the verified collector identity, never from a parameter.
create or replace function public.easy_v2_health_ingest(p_body jsonb, p_daily jsonb, p_run_id uuid)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_account uuid; v_owner uuid; r jsonb; v_src text;
  v_body int := 0; v_daily int := 0; v_skip int := 0; v_conflict int := 0;
  v_status text;
begin
  v_account := easy_private.health_ingest_owner();
  if v_account is null then raise exception 'NO_INGEST_IDENTITY' using errcode='42501'; end if;
  -- The mapped account must still exist and be active.
  if not easy_private.is_active(v_account) then
    raise exception 'ACCOUNT_NOT_ACTIVE' using errcode='42501';
  end if;
  select health_owner_id into v_owner from easy_private.health_device_access where user_id=v_account;
  if v_owner is null then raise exception 'NO_DEVICE_GRANT' using errcode='42501'; end if;
  if p_run_id is null then raise exception 'RUN_ID_REQUIRED' using errcode='22023'; end if;

  for r in select value from jsonb_array_elements(coalesce(p_body,'[]'::jsonb)) loop
    v_src := coalesce(r->>'source','xiaomi_scale');
    -- Only authorised device sources may be ingested; a caller cannot forge 'manual'.
    if v_src not in ('xiaomi_scale','xiaomi_band') then v_skip := v_skip + 1; continue; end if;
    if (r->>'measured_at') is null or (r->>'weight_kg') is null
       or (r->>'weight_kg')::numeric <= 0 then
      -- One unusable row must not block the whole batch.
      v_skip := v_skip + 1; continue;
    end if;
    begin
    insert into public.health_body_measurements(
      owner_id, measured_at, time_precision, source, source_record_id, device,
      weight_kg, bmi, body_fat_pct, muscle_rate_pct, muscle_mass_kg, skeletal_muscle_mass_kg,
      bone_mass_kg, visceral_fat_level, basal_metabolism_kcal, body_score, whr)
    values(v_owner,(r->>'measured_at')::timestamptz,coalesce(r->>'time_precision','exact'),
      v_src,r->>'source_record_id',r->>'device',
      (r->>'weight_kg')::numeric,(r->>'bmi')::numeric,(r->>'body_fat_pct')::numeric,
      (r->>'muscle_rate_pct')::numeric,(r->>'muscle_mass_kg')::numeric,
      (r->>'skeletal_muscle_mass_kg')::numeric,(r->>'bone_mass_kg')::numeric,
      (r->>'visceral_fat_level')::numeric,(r->>'basal_metabolism_kcal')::int,
      (r->>'body_score')::numeric,(r->>'whr')::numeric)
    on conflict(owner_id, measured_at) do update set
      bmi=coalesce(excluded.bmi,public.health_body_measurements.bmi),
      body_fat_pct=coalesce(excluded.body_fat_pct,public.health_body_measurements.body_fat_pct),
      muscle_rate_pct=coalesce(excluded.muscle_rate_pct,public.health_body_measurements.muscle_rate_pct),
      muscle_mass_kg=coalesce(excluded.muscle_mass_kg,public.health_body_measurements.muscle_mass_kg),
      skeletal_muscle_mass_kg=coalesce(excluded.skeletal_muscle_mass_kg,public.health_body_measurements.skeletal_muscle_mass_kg),
      bone_mass_kg=coalesce(excluded.bone_mass_kg,public.health_body_measurements.bone_mass_kg),
      visceral_fat_level=coalesce(excluded.visceral_fat_level,public.health_body_measurements.visceral_fat_level),
      basal_metabolism_kcal=coalesce(excluded.basal_metabolism_kcal,public.health_body_measurements.basal_metabolism_kcal),
      body_score=coalesce(excluded.body_score,public.health_body_measurements.body_score),
      whr=coalesce(excluded.whr,public.health_body_measurements.whr), updated_at=now()
    -- Source protection inside the conflict target: a different source is never overwritten.
    where public.health_body_measurements.source = excluded.source;
    if found then v_body := v_body + 1; else v_conflict := v_conflict + 1; end if;
    exception
      -- Only identifiable per-row data errors are isolated; permission, connection
      -- and structural failures must still abort the whole transaction.
      when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow
        or check_violation or not_null_violation then
        v_skip := v_skip + 1;
    end;
  end loop;

  for r in select value from jsonb_array_elements(coalesce(p_daily,'[]'::jsonb)) loop
    v_src := coalesce(r->>'source','xiaomi_band');
    if v_src not in ('xiaomi_scale','xiaomi_band') then v_skip := v_skip + 1; continue; end if;
    if (r->>'summary_date') is null then v_skip := v_skip + 1; continue; end if;
    begin
    insert into public.health_daily_summary(owner_id,summary_date,source,steps,
      sleep_minutes,sleep_deep_minutes,sleep_light_minutes,sleep_rem_minutes,
      sleep_awake_minutes,sleep_score,resting_hr_bpm)
    values(v_owner,(r->>'summary_date')::date,v_src,
      (r->>'steps')::bigint,(r->>'sleep_minutes')::int,(r->>'sleep_deep_minutes')::int,
      (r->>'sleep_light_minutes')::int,(r->>'sleep_rem_minutes')::int,
      (r->>'sleep_awake_minutes')::int,(r->>'sleep_score')::numeric,(r->>'resting_hr_bpm')::numeric)
    on conflict(owner_id, summary_date) do update set
      steps=coalesce(excluded.steps,public.health_daily_summary.steps),
      sleep_minutes=coalesce(excluded.sleep_minutes,public.health_daily_summary.sleep_minutes),
      sleep_deep_minutes=coalesce(excluded.sleep_deep_minutes,public.health_daily_summary.sleep_deep_minutes),
      sleep_light_minutes=coalesce(excluded.sleep_light_minutes,public.health_daily_summary.sleep_light_minutes),
      sleep_rem_minutes=coalesce(excluded.sleep_rem_minutes,public.health_daily_summary.sleep_rem_minutes),
      sleep_awake_minutes=coalesce(excluded.sleep_awake_minutes,public.health_daily_summary.sleep_awake_minutes),
      sleep_score=coalesce(excluded.sleep_score,public.health_daily_summary.sleep_score),
      resting_hr_bpm=coalesce(excluded.resting_hr_bpm,public.health_daily_summary.resting_hr_bpm), updated_at=now()
    where public.health_daily_summary.source = excluded.source;
    if found then v_daily := v_daily + 1; else v_conflict := v_conflict + 1; end if;
    exception
      when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow
        or check_violation or not_null_violation then
        v_skip := v_skip + 1;
    end;
  end loop;

  v_status := case
    when v_body + v_daily = 0 and (v_skip > 0 or v_conflict > 0) then 'failure'
    when v_conflict > 0 or v_skip > 0 then 'partial'
    else 'success' end;
  insert into public.health_sync_logs(run_id,owner_id,source,mode,status,body_rows,daily_rows,warning_count,finished_at)
  values(p_run_id,v_owner,'xiaomi','account',v_status,v_body,v_daily,v_skip+v_conflict,now())
  on conflict(run_id) do update set status=excluded.status,body_rows=excluded.body_rows,
    daily_rows=excluded.daily_rows,warning_count=excluded.warning_count,finished_at=now()
  -- A run id belonging to another owner must never be rewritten.
  where public.health_sync_logs.owner_id = v_owner;
  if not found then
    raise exception 'RUN_ID_OWNER_MISMATCH' using errcode='42501';
  end if;

  return jsonb_build_object('ok',true,'owner_id',v_account,'body_rows',v_body,
    'daily_rows',v_daily,'skipped',v_skip,'conflicts',v_conflict,'status',v_status);
end $$;

revoke all on function public.easy_v2_health_ingest(jsonb,jsonb,uuid) from public, anon, authenticated, service_role;

-- Grant EXECUTE only to the real collector role. Create it operationally, never in this file:
--   create role health_ingest_he login password '<from keychain>';
--   insert into easy_private.health_ingest_map(db_role, owner_id)
--     values ('health_ingest_he', '<何的真实 Auth UUID from easy_private.accounts>');
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'health_ingest_he') then
    execute 'grant usage on schema easy_private, public to health_ingest_he';
    execute 'grant execute on function public.easy_v2_health_ingest(jsonb,jsonb,uuid) to health_ingest_he';
  end if;
end $$;
-- Read: account is auth.uid(); the device owner comes only from the explicit
-- grant. Empty results are not evidence of a missing grant.
create or replace function public.easy_v2_health_read(p_from date default null, p_to date default null, p_limit integer default 2000)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_account uuid := auth.uid(); v_owner uuid; v_from date; v_to date;
begin
  if v_account is null or not coalesce(easy_private.caller_ready(),false) then
    raise exception 'ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  v_to := coalesce(p_to,(now() at time zone 'Asia/Shanghai')::date);
  v_from := coalesce(p_from, v_to - 29);
  if v_from > v_to or p_limit is null or p_limit < 1 or p_limit > 5000 then
    raise exception 'INVALID_ARGUMENTS' using errcode='22023';
  end if;
  select health_owner_id into v_owner from easy_private.health_device_access where user_id=v_account;
  if v_owner is null then
    return jsonb_build_object('ok',true,'owner_id',v_account,'binding','unbound');
  end if;
  return jsonb_build_object('ok',true,'owner_id',v_account,'binding','bound','health_owner_id',v_owner,
    'body_measurements',(select coalesce(jsonb_agg(to_jsonb(q) - 'owner_id' order by q.measured_at),'[]'::jsonb)
      from (select * from public.health_body_measurements where owner_id=v_owner
            and source in ('xiaomi_scale','xiaomi_band')
            and measured_at >= (v_from::timestamp at time zone 'Asia/Shanghai')
            and measured_at < ((v_to+1)::timestamp at time zone 'Asia/Shanghai')
            order by measured_at desc limit p_limit) q),
    'daily_summaries',(select coalesce(jsonb_agg(to_jsonb(q) - 'owner_id' order by q.summary_date),'[]'::jsonb)
      from (select * from public.health_daily_summary where owner_id=v_owner
            and source in ('xiaomi_scale','xiaomi_band')
            and summary_date between v_from and v_to order by summary_date desc limit p_limit) q),
    'last_sync_at',(select max(finished_at) from public.health_sync_logs
      where owner_id=v_owner and source in ('xiaomi','xiaomi_scale','xiaomi_band') and status='success'));
end $$;

revoke all on function public.easy_v2_health_read(date,date,integer) from public, anon, authenticated, service_role;
grant execute on function public.easy_v2_health_read(date,date,integer) to authenticated;

commit;
