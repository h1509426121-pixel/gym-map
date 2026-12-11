-- Easy Pro — Xiaomi health incremental sync on Supabase Cron + Edge Function.
-- 需要生产库变更，需管理员连接与备份后执行。本文件从未在生产库执行，本轮也没有连接生产库。
--
-- Prerequisite: scripts/sql/easy_v2_health.sql (easy_private.health_ingest_map,
-- easy_private.health_device_access, easy_private.is_active and
-- public.easy_v2_health_ingest). Apply that first, then this file.
--
-- Sections, applied in this order, each in its own transaction:
--   -- @section: migration   tables, contract functions, grants
--   -- @section: cron        pg_cron + pg_net schedule, retry backoff and log
--
-- No secret is in this file:
--   * the Xiaomi session (an account-level credential) lives in Supabase Vault and
--     is only named by easy_private.health_sync_credentials.credential_ref;
--   * the cron -> function shared secret lives in Vault as
--     'easy_health_sync_cron_secret';
--   * the collector DSN is an Edge Function secret (EASY_HEALTH_INGEST_DSN).
--
-- The write path is the existing public.easy_v2_health_ingest(jsonb, jsonb, uuid):
-- the owner comes from the verified collector identity, a caller cannot forge
-- 'manual', and a row of another source is never overwritten.

-- @section: migration
begin;

create extension if not exists supabase_vault with schema vault;

-- 1. Credential reference per health data owner. The secret itself is in Vault.
create table if not exists easy_private.health_sync_credentials(
  owner_id uuid primary key,
  credential_ref text not null unique,
  time_zone text not null default 'Asia/Shanghai',
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table easy_private.health_sync_credentials enable row level security;
revoke all on table easy_private.health_sync_credentials from public, anon, authenticated, service_role;

-- 2. Authorised device bindings. The Xiaomi account API is account-wide and has no
--    device list, so a binding is one authorised data source of that account.
create table if not exists easy_private.health_sync_devices(
  owner_id uuid not null,
  source text not null check (source in ('xiaomi_scale','xiaomi_band')),
  device_label text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (owner_id, source)
);
alter table easy_private.health_sync_devices enable row level security;
revoke all on table easy_private.health_sync_devices from public, anon, authenticated, service_role;

-- 3. Watermark per owner and source. Only a confirmed run advances it.
create table if not exists easy_private.health_sync_cursors(
  owner_id uuid not null,
  source text not null check (source in ('xiaomi_scale','xiaomi_band')),
  last_success_date date,
  last_run_at timestamptz,
  last_run_id uuid,
  last_status text,
  primary key (owner_id, source)
);
alter table easy_private.health_sync_cursors enable row level security;
revoke all on table easy_private.health_sync_cursors from public, anon, authenticated, service_role;

-- 4. What the existing health tables cannot hold: the recorded zone, the units of
--    the stored values, the device id and the untouched source row.
create table if not exists public.health_measurement_provenance(
  owner_id uuid not null,
  kind text not null check (kind in ('body','daily')),
  row_key text not null,
  source text not null check (source in ('xiaomi_scale','xiaomi_band')),
  source_record_id text,
  device text,
  device_id text,
  recorded_timezone text,
  units jsonb not null default '{}'::jsonb,
  raw jsonb,
  updated_at timestamptz not null default now(),
  primary key (owner_id, kind, row_key)
);
alter table public.health_measurement_provenance enable row level security;
revoke all on table public.health_measurement_provenance from public, anon, authenticated, service_role;

-- 5. Derived values, kept apart from measured ones. A derived figure may never
--    carry the name of a measured column, so it can never shadow a measurement.
create table if not exists public.health_derived_values(
  owner_id uuid not null,
  measured_at timestamptz not null,
  metric text not null check (metric not in (
    'weight_kg','bmi','body_fat_pct','muscle_rate_pct','muscle_mass_kg',
    'skeletal_muscle_mass_kg','bone_mass_kg','visceral_fat_level',
    'basal_metabolism_kcal','body_score','whr')),
  value numeric not null,
  unit text not null,
  origin text not null default 'derived' check (origin = 'derived'),
  basis text not null,
  inputs jsonb not null default '{}'::jsonb,
  source text not null check (source in ('xiaomi_scale','xiaomi_band')),
  created_at timestamptz not null default now(),
  primary key (owner_id, measured_at, metric, basis)
);
alter table public.health_derived_values enable row level security;
revoke all on table public.health_derived_values from public, anon, authenticated, service_role;

-- The verified collector identity -> account -> health data owner, with the same
-- checks the ingest contract applies. Never a caller-supplied owner.
create or replace function easy_private.health_sync_context() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_account uuid; v_owner uuid;
begin
  v_account := easy_private.health_ingest_owner();
  if v_account is null then raise exception 'NO_INGEST_IDENTITY' using errcode='42501'; end if;
  if not easy_private.is_active(v_account) then
    raise exception 'ACCOUNT_NOT_ACTIVE' using errcode='42501';
  end if;
  select health_owner_id into v_owner from easy_private.health_device_access where user_id = v_account;
  if v_owner is null then raise exception 'NO_DEVICE_GRANT' using errcode='42501'; end if;
  return jsonb_build_object('account_id', v_account, 'owner_id', v_owner);
end $$;

-- What one sync run needs before it reads anything from Xiaomi.
create or replace function public.easy_v2_health_sync_state() returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_ctx jsonb; v_owner uuid; v_account uuid; v_ref text; v_tz text; v_enabled boolean;
begin
  v_ctx := easy_private.health_sync_context();
  v_account := (v_ctx->>'account_id')::uuid;
  v_owner := (v_ctx->>'owner_id')::uuid;
  select credential_ref, time_zone, enabled into v_ref, v_tz, v_enabled
    from easy_private.health_sync_credentials where owner_id = v_owner;
  return jsonb_build_object(
    'ok', true,
    'account_id', v_account,
    'owner_id', v_owner,
    'credential_ref', v_ref,
    'time_zone', coalesce(v_tz, 'Asia/Shanghai'),
    'credential_enabled', coalesce(v_enabled, false),
    'devices', coalesce((select jsonb_agg(jsonb_build_object(
          'source', d.source, 'device_label', d.device_label, 'enabled', d.enabled) order by d.source)
        from easy_private.health_sync_devices d where d.owner_id = v_owner), '[]'::jsonb),
    'cursors', coalesce((select jsonb_object_agg(c.source, jsonb_build_object(
          'last_success_date', c.last_success_date, 'last_run_at', c.last_run_at,
          'last_run_id', c.last_run_id, 'last_status', c.last_status))
        from easy_private.health_sync_cursors c where c.owner_id = v_owner), '{}'::jsonb)
  );
end $$;

-- The stored Xiaomi session of this owner's credential reference, decrypted from
-- Vault. Only the collector role may call it; the value is never logged.
create or replace function public.easy_v2_health_sync_credential_read() returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_owner uuid; v_ref text; v_secret text; v_session jsonb;
begin
  v_owner := (easy_private.health_sync_context()->>'owner_id')::uuid;
  select credential_ref into v_ref from easy_private.health_sync_credentials
   where owner_id = v_owner and enabled;
  if v_ref is null then raise exception 'NO_CREDENTIAL' using errcode='42501'; end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = v_ref;
  if v_secret is null then raise exception 'CREDENTIAL_NOT_FOUND' using errcode='42501'; end if;
  v_session := v_secret::jsonb;
  if jsonb_typeof(v_session) <> 'object' then
    raise exception 'CREDENTIAL_INVALID' using errcode='22023';
  end if;
  return v_session;
end $$;

-- Persist a renewed session (a rotated passToken must not be lost).
create or replace function public.easy_v2_health_sync_credential_write(p_session jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_owner uuid; v_ref text; v_id uuid;
begin
  v_owner := (easy_private.health_sync_context()->>'owner_id')::uuid;
  select credential_ref into v_ref from easy_private.health_sync_credentials
   where owner_id = v_owner and enabled;
  if v_ref is null then raise exception 'NO_CREDENTIAL' using errcode='42501'; end if;
  if p_session is null or jsonb_typeof(p_session) <> 'object' then
    raise exception 'CREDENTIAL_INVALID' using errcode='22023';
  end if;
  select id into v_id from vault.secrets where name = v_ref;
  if v_id is null then raise exception 'CREDENTIAL_NOT_FOUND' using errcode='42501'; end if;
  perform vault.update_secret(v_id, p_session::text);
  return jsonb_build_object('ok', true);
end $$;

-- Provenance rows. Same idempotency key as the measurement they belong to, and a
-- row of another source (a manual record) is never overwritten.
create or replace function public.easy_v2_health_provenance_upsert(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_owner uuid; r jsonb; v_src text; v_kind text; v_key text;
  v_written int := 0; v_conflict int := 0; v_skip int := 0;
begin
  v_owner := (easy_private.health_sync_context()->>'owner_id')::uuid;
  for r in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    v_src := coalesce(r->>'source', '');
    v_kind := r->>'kind';
    v_key := r->>'row_key';
    if v_src not in ('xiaomi_scale','xiaomi_band') or v_kind not in ('body','daily') or v_key is null then
      v_skip := v_skip + 1; continue;
    end if;
    begin
      insert into public.health_measurement_provenance(
        owner_id, kind, row_key, source, source_record_id, device, device_id,
        recorded_timezone, units, raw, updated_at)
      values (v_owner, v_kind, v_key, v_src, r->>'source_record_id', r->>'device', r->>'device_id',
        r->>'recorded_timezone', coalesce(r->'units', '{}'::jsonb), r->'raw', now())
      on conflict (owner_id, kind, row_key) do update set
        source_record_id = coalesce(excluded.source_record_id, public.health_measurement_provenance.source_record_id),
        device = coalesce(excluded.device, public.health_measurement_provenance.device),
        device_id = coalesce(excluded.device_id, public.health_measurement_provenance.device_id),
        recorded_timezone = coalesce(excluded.recorded_timezone, public.health_measurement_provenance.recorded_timezone),
        units = excluded.units,
        raw = coalesce(excluded.raw, public.health_measurement_provenance.raw),
        updated_at = now()
      where public.health_measurement_provenance.source = excluded.source;
      if found then v_written := v_written + 1; else v_conflict := v_conflict + 1; end if;
    exception
      when invalid_text_representation or check_violation or not_null_violation then
        v_skip := v_skip + 1;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'written', v_written, 'conflicts', v_conflict, 'skipped', v_skip);
end $$;

-- Derived values only. The table's own constraints keep them out of measured fields.
create or replace function public.easy_v2_health_derived_upsert(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_owner uuid; r jsonb; v_src text; v_written int := 0; v_conflict int := 0; v_skip int := 0;
begin
  v_owner := (easy_private.health_sync_context()->>'owner_id')::uuid;
  for r in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    v_src := coalesce(r->>'source', '');
    if v_src not in ('xiaomi_scale','xiaomi_band')
       or (r->>'measured_at') is null or (r->>'metric') is null
       or (r->>'value') is null or (r->>'unit') is null or (r->>'basis') is null then
      v_skip := v_skip + 1; continue;
    end if;
    begin
      insert into public.health_derived_values(
        owner_id, measured_at, metric, value, unit, origin, basis, inputs, source)
      values (v_owner, (r->>'measured_at')::timestamptz, r->>'metric', (r->>'value')::numeric,
        r->>'unit', 'derived', r->>'basis', coalesce(r->'inputs', '{}'::jsonb), v_src)
      on conflict (owner_id, measured_at, metric, basis) do update set
        value = excluded.value, unit = excluded.unit, inputs = excluded.inputs, created_at = now()
      where public.health_derived_values.source = excluded.source;
      if found then v_written := v_written + 1; else v_conflict := v_conflict + 1; end if;
    exception
      when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow
        or check_violation or not_null_violation then
        v_skip := v_skip + 1;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'written', v_written, 'conflicts', v_conflict, 'skipped', v_skip);
end $$;

-- Watermark. A run that was not fully confirmed keeps the previous one, so the
-- same range is retried instead of being skipped.
create or replace function public.easy_v2_health_sync_cursor_advance(
  p_source text, p_to date, p_run_id uuid, p_status text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_owner uuid; v_last date;
begin
  if p_source is null or p_source not in ('xiaomi_scale','xiaomi_band') then
    raise exception 'INVALID_SOURCE' using errcode='22023';
  end if;
  if p_to is null or p_run_id is null or p_status is null then
    raise exception 'INVALID_ARGUMENTS' using errcode='22023';
  end if;
  v_owner := (easy_private.health_sync_context()->>'owner_id')::uuid;
  insert into easy_private.health_sync_cursors(
    owner_id, source, last_success_date, last_run_at, last_run_id, last_status)
  values (v_owner, p_source, case when p_status = 'success' then p_to else null end,
    now(), p_run_id, p_status)
  on conflict (owner_id, source) do update set
    last_success_date = case when p_status = 'success' then p_to
                             else easy_private.health_sync_cursors.last_success_date end,
    last_run_at = now(), last_run_id = p_run_id, last_status = p_status;
  select last_success_date into v_last from easy_private.health_sync_cursors
   where owner_id = v_owner and source = p_source;
  return jsonb_build_object('ok', true, 'source', p_source, 'status', p_status,
    'last_success_date', v_last);
end $$;

revoke all on function public.easy_v2_health_sync_state() from public, anon, authenticated, service_role;
revoke all on function public.easy_v2_health_sync_credential_read() from public, anon, authenticated, service_role;
revoke all on function public.easy_v2_health_sync_credential_write(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.easy_v2_health_provenance_upsert(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.easy_v2_health_derived_upsert(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.easy_v2_health_sync_cursor_advance(text, date, uuid, text) from public, anon, authenticated, service_role;

-- EXECUTE only for the real collector roles that already have an owner mapping.
-- Re-run this section after adding a role to easy_private.health_ingest_map.
do $$
declare r record;
begin
  for r in select db_role from easy_private.health_ingest_map loop
    execute format('grant usage on schema public to %I', r.db_role);
    execute format('grant execute on function public.easy_v2_health_sync_state() to %I', r.db_role);
    execute format('grant execute on function public.easy_v2_health_sync_credential_read() to %I', r.db_role);
    execute format('grant execute on function public.easy_v2_health_sync_credential_write(jsonb) to %I', r.db_role);
    execute format('grant execute on function public.easy_v2_health_provenance_upsert(jsonb) to %I', r.db_role);
    execute format('grant execute on function public.easy_v2_health_derived_upsert(jsonb) to %I', r.db_role);
    execute format('grant execute on function public.easy_v2_health_sync_cursor_advance(text, date, uuid, text) to %I', r.db_role);
  end loop;
end $$;

-- Operational seed, run by the administrator after review (no secret here):
--   select vault.create_secret('<mifit session json>', 'easy_xiaomi_session_he',
--          'Xiaomi session of the owner''s health dataset');
--   insert into easy_private.health_sync_credentials(owner_id, credential_ref)
--     values ('<health_owner_id>', 'easy_xiaomi_session_he');
--   insert into easy_private.health_sync_devices(owner_id, source, device_label) values
--     ('<health_owner_id>', 'xiaomi_scale', '小米体脂秤'),
--     ('<health_owner_id>', 'xiaomi_band', '小米手环');

commit;

-- @section: cron
begin;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Non-secret cron configuration. The job does nothing until an administrator
-- sets the project URL and enables it.
create table if not exists easy_private.health_sync_cron_config(
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table easy_private.health_sync_cron_config enable row level security;
revoke all on table easy_private.health_sync_cron_config from public, anon, authenticated, service_role;

insert into easy_private.health_sync_cron_config(key, value) values
  ('enabled', 'false'),
  ('project_url', ''),
  ('function_slug', 'xiaomi-health-sync'),
  ('min_interval_minutes', '60'),
  ('max_attempts', '3')
on conflict (key) do nothing;

-- One row per invocation: the request, its outcome and the retry position.
create table if not exists easy_private.health_sync_cron_log(
  id bigint generated always as identity primary key,
  request_id bigint,
  attempt integer not null default 1,
  requested_at timestamptz not null default now(),
  finished_at timestamptz,
  http_status integer,
  ok boolean,
  error text,
  response text
);
alter table easy_private.health_sync_cron_log enable row level security;
revoke all on table easy_private.health_sync_cron_log from public, anon, authenticated, service_role;

create or replace function easy_private.health_sync_cron_fire(p_force boolean default false) returns bigint
language plpgsql security definer set search_path='' as $$
declare
  v_enabled text; v_url text; v_slug text; v_secret text;
  v_minutes_text text; v_max_attempts_text text;
  v_minutes int; v_max_attempts int;
  v_last_attempt timestamptz; v_last_ok timestamptz; v_attempts int := 0;
  v_request_id bigint; v_net text; v_headers jsonb; v_body jsonb;
begin
  select value into v_enabled from easy_private.health_sync_cron_config where key = 'enabled';
  if coalesce(v_enabled, 'false') <> 'true' and not p_force then return null; end if;

  select value into v_url from easy_private.health_sync_cron_config where key = 'project_url';
  select value into v_slug from easy_private.health_sync_cron_config where key = 'function_slug';
  select value into v_minutes_text from easy_private.health_sync_cron_config where key = 'min_interval_minutes';
  select value into v_max_attempts_text from easy_private.health_sync_cron_config where key = 'max_attempts';
  v_minutes := coalesce(nullif(v_minutes_text, '')::int, 60);
  v_max_attempts := coalesce(nullif(v_max_attempts_text, '')::int, 3);

  select decrypted_secret into v_secret from vault.decrypted_secrets
   where name = 'easy_health_sync_cron_secret';
  if coalesce(v_url, '') = '' or coalesce(v_slug, '') = '' or v_secret is null then
    insert into easy_private.health_sync_cron_log(attempt, ok, error, finished_at)
      values (1, false, 'CRON_NOT_CONFIGURED', now());
    return null;
  end if;

  select max(requested_at) into v_last_attempt from easy_private.health_sync_cron_log;
  select max(requested_at) into v_last_ok from easy_private.health_sync_cron_log where ok;
  select count(*) into v_attempts from easy_private.health_sync_cron_log
   where requested_at > coalesce(v_last_ok, '-infinity'::timestamptz);

  -- Hourly cadence: nothing to do while the last success is still fresh.
  if v_last_ok is not null and now() < v_last_ok + make_interval(mins => v_minutes) then
    return null;
  end if;
  -- Backoff between attempts of the same cycle (5, 10, 20 ... minutes).
  if v_last_attempt is not null
     and now() < v_last_attempt + make_interval(mins => least(v_minutes, (5 * (2 ^ greatest(v_attempts - 1, 0)))::int)) then
    return null;
  end if;
  -- The cycle is exhausted: wait for the next one instead of hammering the service.
  if v_attempts >= v_max_attempts and v_last_attempt is not null
     and now() < v_last_attempt + make_interval(hours => 6) then
    return null;
  end if;

  select n.nspname into v_net from pg_extension e join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_net';
  if v_net is null then raise exception 'PG_NET_MISSING' using errcode='42804'; end if;

  v_headers := jsonb_build_object('Content-Type', 'application/json', 'x-easy-sync-secret', v_secret);
  v_body := jsonb_build_object('trigger', 'pg_cron', 'attempt', v_attempts + 1);
  execute format('select %I.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := $4)', v_net)
    into v_request_id
    using rtrim(v_url, '/') || '/functions/v1/' || v_slug, v_headers, v_body, 120000;

  insert into easy_private.health_sync_cron_log(request_id, attempt) values (v_request_id, v_attempts + 1);
  return v_request_id;
end $$;

create or replace function easy_private.health_sync_cron_harvest() returns integer
language plpgsql security definer set search_path='' as $$
declare v_net text; v_done int := 0; r record; v_status int; v_content text; v_error text;
begin
  select n.nspname into v_net from pg_extension e join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_net';
  if v_net is null then return 0; end if;

  if exists (select 1 from information_schema.columns
             where table_schema = v_net and table_name = 'http_response' and column_name = 'request_id') then
    for r in execute format(
      'select l.id, h.status_code, h.content, h.error_msg from easy_private.health_sync_cron_log l
         join %I.http_response h on h.request_id = l.request_id where l.finished_at is null', v_net)
    loop
      update easy_private.health_sync_cron_log
         set finished_at = now(), http_status = r.status_code,
             ok = (r.status_code between 200 and 299 and r.error_msg is null),
             error = r.error_msg, response = left(r.content, 2000)
       where id = r.id;
      v_done := v_done + 1;
    end loop;
  elsif to_regprocedure(format('%I.http_collect_response(bigint)', v_net)) is not null then
    for r in select id, request_id from easy_private.health_sync_cron_log
              where finished_at is null and request_id is not null loop
      execute format('select status_code, content, error_msg from %I.http_collect_response($1)', v_net)
        into v_status, v_content, v_error using r.request_id;
      update easy_private.health_sync_cron_log
         set finished_at = now(), http_status = v_status,
             ok = (v_status between 200 and 299 and v_error is null),
             error = v_error, response = left(v_content, 2000)
       where id = r.id;
      v_done := v_done + 1;
    end loop;
  else
    update easy_private.health_sync_cron_log
       set finished_at = now(), ok = false, error = 'RESPONSE_SOURCE_MISSING'
     where finished_at is null and requested_at < now() - interval '10 minutes';
  end if;
  return v_done;
end $$;

-- Replace any previous schedule instead of adding a second one.
do $$
declare v_jobid bigint;
begin
  for v_jobid in select jobid from cron.job
    where jobname in ('easy-pro-xiaomi-health-sync-fire','easy-pro-xiaomi-health-sync-harvest') loop
    perform cron.unschedule(v_jobid);
  end loop;
end $$;

select cron.schedule('easy-pro-xiaomi-health-sync-fire', '*/15 * * * *',
  $job$select easy_private.health_sync_cron_fire();$job$);
select cron.schedule('easy-pro-xiaomi-health-sync-harvest', '*/5 * * * *',
  $job$select easy_private.health_sync_cron_harvest();$job$);

-- Operational seed, run by the administrator (no secret here):
--   select vault.create_secret('<random 32+ bytes>', 'easy_health_sync_cron_secret',
--          'Shared secret of the pg_cron -> Edge Function call');
--   update easy_private.health_sync_cron_config set value = 'https://<project-ref>.supabase.co'
--     where key = 'project_url';
--   update easy_private.health_sync_cron_config set value = 'true' where key = 'enabled';
-- The same secret value is set as the Edge Function secret EASY_HEALTH_SYNC_SECRET.

-- 9. Read enrichment: the canonical health tables cannot hold the device id, the
--    recorded zone or the stored units, so the read joins the provenance rows.
--    A malformed row_key must never break a read, hence the guarded cast.
create or replace function easy_private.safe_timestamptz(p_text text) returns timestamptz
language plpgsql immutable set search_path='' as $$
begin
  if p_text is null or p_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then return null; end if;
  return p_text::timestamptz;
exception when others then return null;
end $$;
revoke all on function easy_private.safe_timestamptz(text) from public,anon,authenticated,service_role;

create or replace function public.easy_v2_health_read(p_from date default null, p_to date default null, p_limit integer default 2000)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_account uuid := auth.uid(); v_owner uuid; v_from date; v_to date;
begin
  if v_account is null or not coalesce(easy_private.caller_ready(),false) then
    raise exception 'ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  v_to := coalesce(p_to,(now() at time zone 'Asia/Shanghai')::date);
  v_from := coalesce(p_from, v_to - 89);
  if v_from > v_to or p_limit is null or p_limit < 1 or p_limit > 5000 then
    raise exception 'INVALID_ARGUMENTS' using errcode='22023';
  end if;
  select health_owner_id into v_owner from easy_private.health_device_access where user_id=v_account;
  if v_owner is null then
    return jsonb_build_object('ok',true,'owner_id',v_account,'binding','unbound');
  end if;
  return jsonb_build_object('ok',true,'owner_id',v_account,'binding','bound','health_owner_id',v_owner,
    'body_measurements',(select coalesce(jsonb_agg((to_jsonb(q) - 'owner_id') || coalesce(prov.extra,'{}'::jsonb) order by q.measured_at),'[]'::jsonb)
      from (select * from public.health_body_measurements where owner_id=v_owner
            and source in ('xiaomi_scale','xiaomi_band')
            and measured_at >= (v_from::timestamp at time zone 'Asia/Shanghai')
            and measured_at < ((v_to+1)::timestamp at time zone 'Asia/Shanghai')
            order by measured_at desc limit p_limit) q
      left join lateral (
        select jsonb_strip_nulls(jsonb_build_object(
          'device',p.device,'device_id',p.device_id,'recorded_timezone',p.recorded_timezone,
          'units',p.units,'source_record_id',p.source_record_id)) as extra
        from public.health_measurement_provenance p
        where p.owner_id=v_owner and p.kind='body'
          and easy_private.safe_timestamptz(p.row_key) = q.measured_at
        order by p.updated_at desc limit 1
      ) prov on true),
    'daily_summaries',(select coalesce(jsonb_agg((to_jsonb(q) - 'owner_id') || coalesce(prov.extra,'{}'::jsonb) order by q.summary_date),'[]'::jsonb)
      from (select * from public.health_daily_summary where owner_id=v_owner
            and source in ('xiaomi_scale','xiaomi_band')
            and summary_date between v_from and v_to order by summary_date desc limit p_limit) q
      left join lateral (
        select jsonb_strip_nulls(jsonb_build_object(
          'recorded_timezone',p.recorded_timezone,'units',p.units,'source_record_id',p.source_record_id)) as extra
        from public.health_measurement_provenance p
        where p.owner_id=v_owner and p.kind='daily' and p.row_key = q.summary_date::text
        order by p.updated_at desc limit 1
      ) prov on true),
    'last_sync_at',(select max(finished_at) from public.health_sync_logs
      where owner_id=v_owner and source in ('xiaomi','xiaomi_scale','xiaomi_band') and status='success'));
end $$;

revoke all on function public.easy_v2_health_read(date,date,integer) from public, anon, authenticated, service_role;
grant execute on function public.easy_v2_health_read(date,date,integer) to authenticated;

commit;
