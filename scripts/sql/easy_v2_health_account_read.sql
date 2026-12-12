-- Easy Pro: account-scoped Xiaomi health read, replacing the password-gated health_read.
--
-- Production facts this file is written against (read-only, 2026-12-13):
--   public.health_body_measurements / public.health_daily_summary hold the real rows,
--   all with source = 'mi_fitness_cloud' (the collector that actually writes them);
--   public.health_sync_logs records the runs; the owner is one health dataset id.
-- The client accepts 'xiaomi_scale' / 'xiaomi_band' as the older contract labels.
--
-- No secret and no ownership mapping is seeded here: the account -> health dataset
-- link is an explicit, reviewed insert (see the operational seed at the bottom).
begin;

create table if not exists easy_private.health_device_access(
  user_id uuid primary key references easy_private.accounts(user_id),
  health_owner_id uuid not null unique,
  created_at timestamptz not null default now()
);
alter table easy_private.health_device_access enable row level security;
revoke all on table easy_private.health_device_access from public, anon, authenticated, service_role;

create or replace function public.easy_v2_health_read(
  p_from date default null, p_to date default null, p_limit integer default 2000)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_account uuid := auth.uid(); v_owner uuid; v_from date; v_to date;
begin
  if v_account is null or not coalesce(easy_private.caller_ready(), false) then
    raise exception 'ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  v_to := coalesce(p_to, (now() at time zone 'Asia/Shanghai')::date);
  v_from := coalesce(p_from, v_to - 89);
  if v_from > v_to or p_limit is null or p_limit < 1 or p_limit > 5000 then
    raise exception 'INVALID_ARGUMENTS' using errcode='22023';
  end if;
  select health_owner_id into v_owner from easy_private.health_device_access where user_id = v_account;
  if v_owner is null then
    return jsonb_build_object('ok', true, 'owner_id', v_account, 'binding', 'unbound');
  end if;
  return jsonb_build_object(
    'ok', true, 'owner_id', v_account, 'binding', 'bound', 'health_owner_id', v_owner,
    'body_measurements', (
      select coalesce(jsonb_agg(to_jsonb(q) - 'owner_id' order by q.measured_at), '[]'::jsonb)
      from (
        select * from public.health_body_measurements
         where owner_id = v_owner
           and source in ('xiaomi_scale', 'xiaomi_band', 'mi_fitness_cloud')
           and measured_at >= (v_from::timestamp at time zone 'Asia/Shanghai')
           and measured_at < ((v_to + 1)::timestamp at time zone 'Asia/Shanghai')
         order by measured_at desc limit p_limit
      ) q),
    'daily_summaries', (
      select coalesce(jsonb_agg(to_jsonb(q) - 'owner_id' order by q.summary_date), '[]'::jsonb)
      from (
        select * from public.health_daily_summary
         where owner_id = v_owner
           and source in ('xiaomi_scale', 'xiaomi_band', 'mi_fitness_cloud')
           and summary_date between v_from and v_to
         order by summary_date desc limit p_limit
      ) q),
    'last_sync_at', (
      select max(finished_at) from public.health_sync_logs
       where owner_id = v_owner
         and source in ('xiaomi', 'xiaomi_scale', 'xiaomi_band', 'mi_fitness_cloud')
         and status = 'success'));
end $$;

revoke all on function public.easy_v2_health_read(date, date, integer) from public, anon, authenticated, service_role;
grant execute on function public.easy_v2_health_read(date, date, integer) to authenticated;

-- Operational seed, run by the administrator after review (no secret here):
--   insert into easy_private.health_device_access(user_id, health_owner_id)
--     values ('<账户 user_id>', '<health_owner_id>')
--     on conflict (user_id) do nothing;

commit;
