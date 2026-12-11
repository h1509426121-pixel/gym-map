-- Cross-device recycle bin for Easy Pro accounts. STAGED: requires a production
-- review, a backup and a migration rehearsal before it is executed. It never
-- touches the legacy shared table and never grants table access.
--
-- What it adds
-- 1. Deleted rows keep the content they had before deletion, so another device
--    can restore them. Clients that ignore the payload of a deleted row are
--    unaffected.
-- 2. easy_v2_purge permanently removes one tombstone of the calling account.
begin;

-- 1. Keep the last live content on a tombstone.
-- The rule that emptied a tombstone was declared as an unnamed table check, so its generated
-- name depends on how the table was created. Drop it by what it enforces, never by a guessed name.
do $$
declare old_rule text;
begin
  for old_rule in
    select conname from pg_constraint
     where conrelid='easy_private.account_items'::regclass
       and contype='c'
       and pg_get_constraintdef(oid) ilike '%payload = ''{}''::jsonb%'
  loop
    execute format('alter table easy_private.account_items drop constraint %I',old_rule);
  end loop;
end $$;
alter table easy_private.account_items
  drop constraint if exists account_items_deleted_payload_check;
alter table easy_private.account_items
  add constraint account_items_deleted_payload_check
  check (not deleted or jsonb_typeof(payload)='object');

create or replace function easy_private.account_push(p_ops jsonb) returns jsonb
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
    -- A retried delete stays idempotent even though the tombstone now keeps the
    -- previous content: only a live row is compared by payload.
    if found_old and previous.deleted=tomb and (tomb or previous.payload=body) then
      applied:=applied||jsonb_build_array(jsonb_build_object('kind',k,'item_id',i,'seq',previous.seq));
      continue;
    end if;
    if (found_old and previous.seq<>expected) or (not found_old and expected<>0) then
      raise exception 'SYNC_CONFLICT' using errcode='40001';
    end if;
    if not found_old and tomb then raise exception 'UNKNOWN_DELETE' using errcode='22023'; end if;
    current_seq:=current_seq+1;
    insert into easy_private.account_items(owner_id,kind,item_id,payload,deleted,seq,updated_at)
      values(u,k,i,case when tomb then coalesce(previous.payload,'{}'::jsonb) else body end,tomb,current_seq,clock_timestamp())
      on conflict(owner_id,kind,item_id) do update set payload=excluded.payload,deleted=excluded.deleted,seq=excluded.seq,updated_at=excluded.updated_at;
    applied:=applied||jsonb_build_array(jsonb_build_object('kind',k,'item_id',i,'seq',current_seq));
  end loop;
  return jsonb_build_object('owner_id',u,'applied',applied);
end
$$;
revoke all on function easy_private.account_push(jsonb) from public,anon,authenticated,service_role;
grant execute on function easy_private.account_push(jsonb) to authenticated;

-- 2. Permanent deletion of one tombstone of the calling account.
create or replace function easy_private.account_purge(p_kind text,p_item_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); removed integer;
begin
  if u is null or not easy_private.caller_ready() then raise exception 'ACCOUNT_REQUIRED' using errcode='42501'; end if;
  if p_kind is null or p_kind not in ('profile','movement','set','activity','backup','health','measurement')
    or p_item_id is null or length(p_item_id) not between 1 and 250 then
    raise exception 'INVALID_ITEM' using errcode='22023';
  end if;
  perform 1 from easy_private.accounts where user_id=u for update;
  if not easy_private.caller_ready() then raise exception 'ACCOUNT_REQUIRED' using errcode='42501'; end if;
  -- Only an already deleted record can be purged; a live record must be deleted first.
  delete from easy_private.account_items
    where owner_id=u and kind=p_kind and item_id=p_item_id and deleted;
  get diagnostics removed = row_count;
  if removed=0 then raise exception 'UNKNOWN_DELETE' using errcode='22023'; end if;
  return jsonb_build_object('owner_id',u,'purged',true,'kind',p_kind,'item_id',p_item_id);
end
$$;
revoke all on function easy_private.account_purge(text,text) from public,anon,authenticated,service_role;
grant execute on function easy_private.account_purge(text,text) to authenticated;

create or replace function public.easy_v2_purge(p_kind text,p_item_id text) returns jsonb
language sql security invoker set search_path='' as $$
  select easy_private.account_purge(p_kind,p_item_id)
$$;
revoke all on function public.easy_v2_purge(text,text) from public,anon,authenticated,service_role;
grant execute on function public.easy_v2_purge(text,text) to authenticated;

commit;
