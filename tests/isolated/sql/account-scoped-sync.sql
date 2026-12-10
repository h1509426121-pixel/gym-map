-- Additive account-isolated sync. Legacy gym_items is deliberately untouched.
-- Owner identity comes exclusively from a current authenticated session.
create table easy_private.account_items (
  owner_id uuid not null references easy_private.accounts(user_id),
  kind text not null check(kind in ('profile','movement','set','activity','backup','health','measurement')),
  item_id text not null check(length(item_id) between 1 and 250),
  payload jsonb not null default '{}'::jsonb check(jsonb_typeof(payload)='object'),
  deleted boolean not null default false,
  seq bigint not null check(seq>0),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(owner_id,kind,item_id),
  unique(owner_id,seq),
  check(not deleted or payload='{}'::jsonb)
);
alter table easy_private.account_items enable row level security;
revoke all on easy_private.account_items from public,anon,authenticated,service_role;

-- A pull returns only this account. Page cursors advance only to delivered rows,
-- never to a global sequence or past an unseen row. Include deletion markers.
create function easy_private.account_pull(p_since bigint,p_limit integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb;
begin
  if u is null or not easy_private.caller_ready() then
    raise exception 'ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  if p_since is null or p_since<0 or p_limit is null or p_limit not between 1 and 200 then
    raise exception 'INVALID_CURSOR' using errcode='22023';
  end if;
  -- Lock the same row as push/suspension; verify readiness again after lock.
  perform 1 from easy_private.accounts where user_id=u for share;
  if not easy_private.caller_ready() then raise exception 'ACCOUNT_REQUIRED' using errcode='42501'; end if;
  if p_since>coalesce((select max(seq) from easy_private.account_items where owner_id=u),0) then
    raise exception 'CURSOR_RESET_REQUIRED' using errcode='22023';
  end if;
  with page as (
    select kind,item_id,payload,deleted,seq,updated_at
    from easy_private.account_items where owner_id=u and seq>p_since
    order by seq limit p_limit+1
  ), delivered as (
    select * from page order by seq limit p_limit
  )
  select jsonb_build_object('owner_id',u,
    'server_seq',coalesce(max(seq),p_since),
    'has_more',(select count(*)>p_limit from page),
    'items',coalesce(jsonb_agg(to_jsonb(delivered) order by seq),'[]'::jsonb))
    into result from delivered;
  return result;
end
$$;

-- Serialized per owner, not per device. Every mutation requires a known
-- server revision (0 for a new key). Retry of an identical operation is safe.
create function easy_private.account_push(p_ops jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); alias_id text; op jsonb; k text; i text;
  body jsonb; tomb boolean; expected bigint; previous easy_private.account_items%rowtype;
  current_seq bigint; applied jsonb:='[]'::jsonb; found_old boolean;
begin
  if u is null or not easy_private.caller_ready() then raise exception 'ACCOUNT_REQUIRED' using errcode='42501'; end if;
  if p_ops is null or jsonb_typeof(p_ops)<>'array' or octet_length(p_ops::text)>524288 then
    raise exception 'INVALID_BATCH' using errcode='22023';
  end if;
  if jsonb_array_length(p_ops)>100 then raise exception 'INVALID_BATCH' using errcode='22023'; end if;
  if (select count(*) from jsonb_array_elements(p_ops))<>(select count(distinct (x->>'kind',x->>'item_id')) from jsonb_array_elements(p_ops) x) then
    raise exception 'DUPLICATE_BATCH_KEY' using errcode='22023';
  end if;
  select legacy_profile_id into alias_id from easy_private.accounts where user_id=u for update;
  if not easy_private.caller_ready() then raise exception 'ACCOUNT_REQUIRED' using errcode='42501'; end if;
  select coalesce(max(seq),0) into current_seq from easy_private.account_items where owner_id=u;
  for op in select value from jsonb_array_elements(p_ops) loop
    if jsonb_typeof(op)<>'object' or op ? 'owner_id' or op ? 'user_id'
      or jsonb_typeof(op->'deleted') is distinct from 'boolean'
      or jsonb_typeof(op->'expected_seq') is distinct from 'number'
      or coalesce(op->>'expected_seq','') !~ '^[0-9]{1,16}$' then
      raise exception 'INVALID_OPERATION' using errcode='22023';
    end if;
    k:=op->>'kind'; i:=op->>'item_id'; tomb:=(op->>'deleted')::boolean; expected:=(op->>'expected_seq')::bigint;
    if k is null or k not in ('profile','movement','set','activity','backup','health','measurement')
      or i is null or length(i) not between 1 and 250 then
      raise exception 'INVALID_ITEM' using errcode='22023';
    end if;
    body:=case when tomb then '{}'::jsonb else op->'payload' end;
    if body is null or jsonb_typeof(body)<>'object' or octet_length(body::text)>262144 then
      raise exception 'INVALID_PAYLOAD' using errcode='22023';
    end if;
    if not tomb then
      if k='profile' and (i<>u::text and i is distinct from alias_id or body->>'id' is distinct from i) then
        raise exception 'PROFILE_MISMATCH' using errcode='42501';
      end if;
      if k in ('set','activity','backup','health','measurement') and
        (body->>'profileId' is null or (body->>'profileId'<>u::text and body->>'profileId' is distinct from alias_id)) then
        raise exception 'PROFILE_MISMATCH' using errcode='42501';
      end if;
      if k='set' and body->>'id' is distinct from i then raise exception 'ITEM_MISMATCH' using errcode='22023'; end if;
      if k='movement' and body->>'id' is distinct from i then raise exception 'ITEM_MISMATCH' using errcode='22023'; end if;
      if body ? 'owner_id' or body ? 'user_id' then raise exception 'OWNER_FIELD_FORBIDDEN' using errcode='22023'; end if;
    end if;
    select * into previous from easy_private.account_items where owner_id=u and kind=k and item_id=i;
    found_old:=found;
    if found_old and previous.deleted=tomb and previous.payload=body then
      applied:=applied||jsonb_build_array(jsonb_build_object('kind',k,'item_id',i,'seq',previous.seq));
      continue;
    end if;
    if (found_old and previous.seq<>expected) or (not found_old and expected<>0) then
      raise exception 'SYNC_CONFLICT' using errcode='40001';
    end if;
    if not found_old and tomb then raise exception 'UNKNOWN_DELETE' using errcode='22023'; end if;
    current_seq:=current_seq+1;
    insert into easy_private.account_items(owner_id,kind,item_id,payload,deleted,seq,updated_at)
      values(u,k,i,body,tomb,current_seq,clock_timestamp())
      on conflict(owner_id,kind,item_id) do update set payload=excluded.payload,deleted=excluded.deleted,seq=excluded.seq,updated_at=excluded.updated_at;
    applied:=applied||jsonb_build_array(jsonb_build_object('kind',k,'item_id',i,'seq',current_seq));
  end loop;
  -- A push never advances the pull cursor: the caller must pull unseen rows.
  return jsonb_build_object('owner_id',u,'applied',applied);
end
$$;
revoke all on function easy_private.account_pull(bigint,integer),easy_private.account_push(jsonb) from public,anon,authenticated,service_role;
grant usage on schema easy_private to authenticated;
grant execute on function easy_private.account_pull(bigint,integer),easy_private.account_push(jsonb) to authenticated;
-- Invoker wrappers keep privileged implementation out of the exposed schema.
create function public.easy_v2_pull(p_since bigint default 0,p_limit integer default 100) returns jsonb
language sql security invoker set search_path='' as $$
  select easy_private.account_pull(p_since,p_limit)
$$;
create function public.easy_v2_push(p_ops jsonb) returns jsonb
language sql security invoker set search_path='' as $$
  select easy_private.account_push(p_ops)
$$;
revoke all on function public.easy_v2_pull(bigint,integer),public.easy_v2_push(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.easy_v2_pull(bigint,integer),public.easy_v2_push(jsonb) to authenticated;
