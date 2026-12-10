-- Migration preparation only. Never infer ownership from display names.
-- Existing rows (including unattributed tombstones) stay in the legacy table
-- and its private snapshot until an explicit, audited cutover.
create table easy_private.legacy_profile_claims (
  room_id text not null,
  legacy_profile_id text not null,
  owner_id uuid not null unique references easy_private.accounts(user_id),
  confirmed_at timestamptz not null default now(),
  primary key(room_id,legacy_profile_id)
);
alter table easy_private.legacy_profile_claims enable row level security;
revoke all on easy_private.legacy_profile_claims from public,anon,authenticated,service_role;

-- Only the database operator can establish a claim. Require exact known IDs,
-- including the default "self" ID when it actually has legacy data.
create function easy_private.confirm_legacy_claim(p_room text,p_profile text,p_owner uuid) returns void
language plpgsql security invoker set search_path='' as $$
begin
  if p_room is null or p_profile is null or p_owner is null then raise exception 'INVALID_CLAIM'; end if;
  if not exists(select 1 from public.gym_items g where g.room_id=p_room and not g.deleted and
     ((g.kind='profile' and g.item_id=p_profile) or g.payload->>'profileId'=p_profile)) then
    raise exception 'UNKNOWN_LEGACY_PROFILE';
  end if;
  perform 1 from easy_private.accounts where user_id=p_owner and legacy_profile_id=p_profile for update;
  if not found then raise exception 'ACCOUNT_PROFILE_MISMATCH'; end if;
  insert into easy_private.legacy_profile_claims(room_id,legacy_profile_id,owner_id)
    values(p_room,p_profile,p_owner) on conflict do nothing;
  if not exists(select 1 from easy_private.legacy_profile_claims where room_id=p_room and legacy_profile_id=p_profile and owner_id=p_owner) then
    raise exception 'CLAIM_CONFLICT';
  end if;
end
$$;
revoke all on function easy_private.confirm_legacy_claim(text,text,uuid) from public,anon,authenticated,service_role;

-- Counts only: the operator can reconcile unclaimed profiles, records and
-- custom movements without exposing a personal record or a legacy room ID.
create function easy_private.legacy_claim_status() returns jsonb
language sql stable security invoker set search_path='' as $$
  with live as (
    select room_id,kind,item_id,case when kind='profile' then item_id else payload->>'profileId' end profile_id
    from public.gym_items where not deleted
  ), owned as (
    select l.*,c.owner_id from live l left join easy_private.legacy_profile_claims c
      on c.room_id=l.room_id and c.legacy_profile_id=l.profile_id
  )
  select jsonb_build_object(
    'live_total',(select count(*) from live),
    'legacy_profiles',(select count(distinct (room_id,profile_id)) from owned where profile_id is not null),
    'confirmed_profiles',(select count(*) from easy_private.legacy_profile_claims),
    'claimed_rows',(select count(*) from owned where owner_id is not null),
    'unclaimed_profile_rows',(select count(*) from owned where profile_id is not null and owner_id is null),
    'unattributed_live_rows',(select count(*) from owned where profile_id is null),
    'deleted_rows',(select count(*) from public.gym_items where deleted),
    'snapshot_rows',(select count(*) from easy_private.legacy_snapshot_20261208))
$$;
revoke all on function easy_private.legacy_claim_status() from public,anon,authenticated,service_role;
