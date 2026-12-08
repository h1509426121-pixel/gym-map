-- Synthetic isolation test in a subtransaction. No test account persists.
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid();
  r jsonb; op jsonb; before_count bigint;
begin
  select count(*) into before_count from easy_private.account_items;
  begin
    insert into auth.users(id,aud,role,created_at,updated_at) values(a,'authenticated','authenticated',now(),now()),(b,'authenticated','authenticated',now(),now());
    insert into auth.sessions(id,user_id,created_at,updated_at) values(sa,a,now(),now()),(sb,b,now(),now());
    insert into easy_private.accounts(user_id,display_name,must_change_password) values(a,'Isolation test A',false),(b,'Isolation test B',false);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'session_id',sa,'role','authenticated','aal','aal1')::text,true);
    execute 'set local role authenticated';
    op:=jsonb_build_object('kind','set','item_id','same-id','deleted',false,'expected_seq',0,'payload',jsonb_build_object('id','same-id','profileId',a,'weight',35));
    r:=public.easy_v2_push(jsonb_build_array(op));
    if r->>'owner_id'<>a::text or (r->'applied'->0->>'seq')::bigint<>1 then raise exception 'A push failed'; end if;
    r:=public.easy_v2_push(jsonb_build_array(op));
    if (r->'applied'->0->>'seq')::bigint<>1 then raise exception 'retry changed revision'; end if;
    r:=public.easy_v2_pull(0,1);
    if jsonb_array_length(r->'items')<>1 or r->'items'->0->'payload'->>'profileId'<>a::text then raise exception 'A pull failed'; end if;
    begin
      perform public.easy_v2_push(jsonb_build_array(jsonb_set(op,'{payload,profileId}',to_jsonb(b))));
      raise exception 'cross-owner payload accepted';
    exception when insufficient_privilege then null; end;
    begin
      perform public.easy_v2_push(jsonb_build_array(jsonb_set(op,'{payload,weight}','40'::jsonb)));
      raise exception 'stale revision accepted';
    exception when serialization_failure then null; end;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'session_id',sb,'role','authenticated','aal','aal1')::text,true);
    r:=public.easy_v2_pull(0,100);
    if jsonb_array_length(r->'items')<>0 then raise exception 'B read A rows'; end if;
    r:=public.easy_v2_push(jsonb_build_array(jsonb_set(op,'{payload,profileId}',to_jsonb(b))));
    if (r->'applied'->0->>'seq')::bigint<>1 then raise exception 'B independent ID failed'; end if;
    r:=public.easy_v2_push(jsonb_build_array(jsonb_build_object('kind','set','item_id','second','deleted',false,'expected_seq',0,'payload',jsonb_build_object('id','second','profileId',b))));
    r:=public.easy_v2_pull(0,1);
    if not (r->>'has_more')::boolean or (r->>'server_seq')::bigint<>1 then raise exception 'pagination skipped rows'; end if;
    r:=public.easy_v2_pull(1,1);
    if (r->>'has_more')::boolean or r->'items'->0->>'item_id'<>'second' then raise exception 'pagination second page failed'; end if;
    r:=public.easy_v2_push(jsonb_build_array(jsonb_build_object('kind','set','item_id','same-id','deleted',true,'expected_seq',1)));
    r:=public.easy_v2_pull(2,100);
    if jsonb_array_length(r->'items')<>1 or not (r->'items'->0->>'deleted')::boolean then raise exception 'tombstone missing'; end if;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'session_id',sa,'role','authenticated','aal','aal1')::text,true);
    r:=public.easy_v2_pull(0,100);
    if jsonb_array_length(r->'items')<>1 or (r->'items'->0->>'deleted')::boolean then raise exception 'B delete affected A'; end if;
    begin
      perform public.easy_v2_pull(999,100);
      raise exception 'future cursor accepted';
    exception when invalid_parameter_value then null; end;
    execute 'reset role';
    update easy_private.accounts set active=false where user_id=a;
    execute 'set local role authenticated';
    begin
      perform public.easy_v2_pull(0,100);
      raise exception 'suspended account accepted';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
    update easy_private.accounts set active=true where user_id=a;
    delete from auth.sessions where id=sa;
    execute 'set local role authenticated';
    begin
      perform public.easy_v2_pull(0,100);
      raise exception 'revoked session accepted';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
    raise exception 'rollback synthetic fixtures' using errcode='ZT001';
  exception when sqlstate 'ZT001' then null;
  end;
  if (select count(*) from easy_private.account_items)<>before_count or exists(select 1 from auth.users where id in (a,b)) then raise exception 'fixtures persisted'; end if;
end
$$;
select 'PASS: synthetic two-owner isolation, scoped deletes, pagination, stale writes, revoked sessions; fixtures rolled back' as result;
