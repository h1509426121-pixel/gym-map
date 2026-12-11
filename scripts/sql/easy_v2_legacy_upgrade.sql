-- Staging proposal. Requires the existing account, activation and legacy claim
-- schema. Never seeds production identities or changes shared RPC privileges.
begin;

create table easy_private.legacy_upgrade_batches(
  owner_id uuid primary key references easy_private.legacy_profile_claims(owner_id),
  room_id text not null,
  profile_id text not null,
  reviewed jsonb not null,
  cloud_snapshot jsonb not null,
  completed_at timestamptz,
  row_count integer
);
alter table easy_private.legacy_upgrade_batches enable row level security;
revoke all on easy_private.legacy_upgrade_batches from public,anon,authenticated,service_role;
create table easy_private.legacy_upgrade_tombstones(
  room_id text not null, kind text not null, item_id text not null,
  owner_id uuid not null references easy_private.legacy_profile_claims(owner_id),
  primary key(room_id,kind,item_id)
);
alter table easy_private.legacy_upgrade_tombstones enable row level security;
revoke all on easy_private.legacy_upgrade_tombstones from public,anon,authenticated,service_role;

-- Include anonymous legacy tombstones only when reviewed one by one; the room
-- and profile otherwise come from the operator's existing verified claim.
create function easy_private.legacy_upgrade_source(p_room text,p_profile text,p_reviewed jsonb) returns jsonb
language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind',g.kind,'item_id',g.item_id,'payload',g.payload,'deleted',g.deleted,
    'source_seq',g.seq,'updated_at',g.updated_at) order by g.kind,g.item_id),'[]'::jsonb)
  from public.gym_items g
  where g.room_id=p_room and (
    (g.kind='profile' and g.item_id=p_profile)
    or g.payload->>'profileId'=p_profile
    or (g.deleted and g.kind<>'profile' and g.payload->>'profileId' is null and exists(select 1 from jsonb_array_elements(p_reviewed) r
      where r->>'kind'=g.kind and r->>'item_id'=g.item_id and r->'deleted'='true'::jsonb))
  )
$$;
revoke all on function easy_private.legacy_upgrade_source(text,text,jsonb) from public,anon,authenticated,service_role;

-- Private operator step, after independent backup and reconciliation of every
-- device. Entries are full reviewed row versions, never queued blind writes.
create function easy_private.prepare_legacy_upgrade(p_owner uuid,p_reviewed jsonb) returns void
language plpgsql set search_path='' as $$
declare c easy_private.legacy_profile_claims%rowtype; cloud jsonb;
begin
  perform 1 from easy_private.accounts where user_id=p_owner for update;
  select claims.* into c from easy_private.legacy_profile_claims claims
    join easy_private.accounts a on a.user_id=claims.owner_id and a.legacy_profile_id=claims.legacy_profile_id
    where claims.owner_id=p_owner;
  if not found then raise exception 'UPGRADE_NOT_AUTHORIZED'; end if;
  if jsonb_typeof(p_reviewed) is distinct from 'array' or octet_length(p_reviewed::text)>16000000 then
    raise exception 'INVALID_REVIEW';
  end if;
  if not exists(select 1 from jsonb_array_elements(p_reviewed) r
    where r->>'kind'='profile' and r->>'item_id'=c.legacy_profile_id and r->'deleted'='false'::jsonb) then
    raise exception 'PROFILE_NOT_REVIEWED';
  end if;
  if exists(select 1 from jsonb_array_elements(p_reviewed) r where
    coalesce(r->>'kind','') not in ('profile','movement','set','activity','backup','health','measurement')
    or coalesce(length(r->>'item_id'),0) not between 1 and 250
    or jsonb_typeof(r->'payload') is distinct from 'object'
    or jsonb_typeof(r->'deleted') is distinct from 'boolean'
    or (r->'payload') ?| array['owner_id','user_id']
    or (r->>'kind'='profile' and r->>'item_id'<>c.legacy_profile_id)
    or (r->'deleted'='false'::jsonb and (
      (r->>'kind' in ('profile','set','movement') and r#>>'{payload,id}' is distinct from r->>'item_id')
      or (r->>'kind' not in ('profile','movement') and r#>>'{payload,profileId}' is distinct from c.legacy_profile_id)))
    or (r->'deleted'='true'::jsonb and r->'payload'<>'{}'::jsonb)
  ) then raise exception 'REVIEW_OWNER_OR_PAYLOAD_MISMATCH'; end if;
  if exists(select 1 from jsonb_array_elements(p_reviewed) r
    where r->>'kind'='health' and r->>'item_id' like 'manual:%' and (
      r->'deleted'<>'false'::jsonb or coalesce(r#>>'{payload,part}','') not in ('day','profile','library')
      or r->>'item_id' is distinct from ('manual:'||(r#>>'{payload,part}')||':'||c.legacy_profile_id||
        case when r#>>'{payload,part}'='day' then ':'||(r#>>'{payload,day}') else '' end)
      or (r#>>'{payload,part}'='day' and coalesce(r#>>'{payload,day}','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
      or coalesce(jsonb_typeof(r#>'{payload,value}'),'') not in ('null','object')
    )
  ) then raise exception 'INVALID_MANUAL_HEALTH_ROW'; end if;
  if jsonb_array_length(p_reviewed)<>(select count(distinct (r->>'kind',r->>'item_id')) from jsonb_array_elements(p_reviewed) r) then
    raise exception 'DUPLICATE_REVIEW_ROW';
  end if;

  lock table public.gym_items in share mode nowait;
  if exists(select 1 from jsonb_array_elements(p_reviewed) r join public.gym_items g
    on g.room_id=c.room_id and g.kind=r->>'kind' and g.item_id=r->>'item_id'
    where r->'deleted'='true'::jsonb and (not g.deleted or
      (g.payload->>'profileId' is not null and g.payload->>'profileId'<>c.legacy_profile_id)))
  then raise exception 'REVIEW_TOMBSTONE_CONFLICT'; end if;
  cloud:=easy_private.legacy_upgrade_source(c.room_id,c.legacy_profile_id,p_reviewed);
  if exists(select 1 from jsonb_array_elements(cloud) s where not exists (
    select 1 from jsonb_array_elements(p_reviewed) r where r->>'kind'=s->>'kind' and r->>'item_id'=s->>'item_id'
      and r->'payload'=s->'payload' and r->'deleted'=s->'deleted' and (r->>'updated_at')::timestamptz=(s->>'updated_at')::timestamptz
  )) then raise exception 'REVIEW_CLOUD_CONFLICT'; end if;
  insert into easy_private.legacy_upgrade_batches(owner_id,room_id,profile_id,reviewed,cloud_snapshot)
    values(p_owner,c.room_id,c.legacy_profile_id,p_reviewed,cloud)
    on conflict(owner_id) do update set reviewed=excluded.reviewed,cloud_snapshot=excluded.cloud_snapshot
      where easy_private.legacy_upgrade_batches.completed_at is null
        and easy_private.legacy_upgrade_batches.room_id=excluded.room_id
        and easy_private.legacy_upgrade_batches.profile_id=excluded.profile_id;
  if not found then raise exception 'UPGRADE_ALREADY_COMPLETED'; end if;
  delete from easy_private.legacy_upgrade_tombstones where owner_id=p_owner;
  insert into easy_private.legacy_upgrade_tombstones(room_id,kind,item_id,owner_id)
  select c.room_id,r->>'kind',r->>'item_id',p_owner from jsonb_array_elements(p_reviewed) r where r->'deleted'='true'::jsonb;
end
$$;
revoke all on function easy_private.prepare_legacy_upgrade(uuid,jsonb) from public,anon,authenticated,service_role;

-- No client-supplied owner, profile, room or data. Serializes with account sync
-- and checks that the approved cloud snapshot did not change before commit.
create function public.easy_v2_legacy_upgrade(p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a easy_private.accounts%rowtype;
  b easy_private.legacy_upgrade_batches%rowtype; seq_start bigint; verified_count integer;
begin
  if u is null or not coalesce(easy_private.caller_ready(),false) then
    raise exception 'ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  select * into a from easy_private.accounts where user_id=u for update;
  if not coalesce(easy_private.caller_ready(),false) then raise exception 'ACCOUNT_REQUIRED' using errcode='42501'; end if;
  select batch.* into b from easy_private.legacy_upgrade_batches batch
    join easy_private.legacy_profile_claims c using(owner_id)
    where batch.owner_id=u and c.room_id=batch.room_id
      and c.legacy_profile_id=batch.profile_id and a.legacy_profile_id=batch.profile_id;
  if not found then return jsonb_build_object('owner_id',u,'state','unavailable'); end if;
  if b.completed_at is not null then return jsonb_build_object('owner_id',u,'state','claimed','count',b.row_count); end if;
  if p_apply is not true then return jsonb_build_object('owner_id',u,'state','ready','label',a.display_name); end if;

  lock table public.gym_items in share mode nowait;
  if b.cloud_snapshot<>easy_private.legacy_upgrade_source(b.room_id,b.profile_id,b.reviewed) then
    raise exception 'UPGRADE_SOURCE_CHANGED' using errcode='40001';
  end if;
  if exists(select 1 from jsonb_to_recordset(b.reviewed) r(kind text,item_id text,payload jsonb,deleted boolean)
    join easy_private.account_items i on i.owner_id=u and i.kind=r.kind and i.item_id=r.item_id
    where i.payload<>r.payload or i.deleted<>r.deleted) then
    raise exception 'UPGRADE_EXISTING_CONFLICT' using errcode='40001';
  end if;

  select coalesce(max(seq),0) into seq_start from easy_private.account_items where owner_id=u;
  insert into easy_private.account_items(owner_id,kind,item_id,payload,deleted,seq,updated_at)
  select u,r.kind,r.item_id,r.payload,r.deleted,seq_start+row_number() over(order by r.kind,r.item_id),
    coalesce(r.updated_at,statement_timestamp())
  from jsonb_to_recordset(b.reviewed) r(kind text,item_id text,payload jsonb,deleted boolean,updated_at timestamptz)
  where not exists(select 1 from easy_private.account_items i where i.owner_id=u and i.kind=r.kind and i.item_id=r.item_id);
  select count(*) into verified_count
  from jsonb_to_recordset(b.reviewed) r(kind text,item_id text,payload jsonb,deleted boolean,updated_at timestamptz)
  join easy_private.account_items i on i.owner_id=u and i.kind=r.kind and i.item_id=r.item_id
    and i.payload=r.payload and i.deleted=r.deleted and (r.updated_at is null or r.updated_at=i.updated_at);
  if verified_count<>jsonb_array_length(b.reviewed) then raise exception 'UPGRADE_INCOMPLETE'; end if;
  update easy_private.legacy_upgrade_batches set completed_at=clock_timestamp(),row_count=verified_count where owner_id=u;
  return jsonb_build_object('owner_id',u,'state','claimed','count',verified_count);
end
$$;
revoke all on function public.easy_v2_legacy_upgrade(boolean) from public,anon,authenticated,service_role;
grant execute on function public.easy_v2_legacy_upgrade(boolean) to authenticated;
commit;
