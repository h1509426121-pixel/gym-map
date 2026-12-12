-- Easy Pro — account-number sign-up finalization for the no-SMS flow.
--
-- The account number ("数字账号") is a memorable 11-digit identifier used only for
-- identification and sign-in. It is never treated as a real phone number: no SMS, no
-- carrier/ownership checks, no contact or recovery usage. Internal field names keep
-- the historical "phone" naming for compatibility only.
--
-- Deployment order (production, by an administrator, after an independent backup):
--   1. Deploy the easy-phone-auth Edge Function and set PHONE_AUTH_HMAC_KEY (random
--      32+ bytes) and optionally PHONE_EMAIL_DOMAIN. Never commit the key.
--   2. Run this file. It is idempotent and safe to run again.
--   3. Verify the legacy phone trigger still works and keep it until this mechanism
--      is fully verified; do not drop easy_create_phone_member yet. The trigger fires
--      on auth.users.phone, which this flow never sets, so it stays dormant for the
--      new accounts and keeps working for any pre-existing phone-auth identity.
--   4. Operator verification queries:
--        select trigger_name, event_manipulation, action_statement
--          from information_schema.triggers where trigger_name='easy_create_phone_member';
--        select pg_get_functiondef('easy_private.create_phone_member()'::regprocedure);
--        select id,email,phone,raw_user_meta_data->>'phone' as meta_phone
--          from auth.users where email like 'p%@phone.easypro.local';
--
-- The HMAC mapping key lives only in the Edge Function environment. This SQL creates
-- the server-only finalize RPC (service_role only, same gate pattern as activation-gate)
-- which creates the account row and the default training profile "我" for a confirmed
-- email identity. Retries are idempotent; an existing password is never touched here.
begin;

create or replace function easy_private.phone_signup_finalize(p_email text,p_phone text)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  u auth.users%rowtype;
  next_seq bigint;
  created_account boolean := false;
  created_profile boolean := false;
begin
  if p_email is null or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+$' or length(p_email)>320 then
    raise exception 'INVALID_EMAIL' using errcode='22023';
  end if;
  if p_phone is null or p_phone !~ '^[0-9]{11}$' then
    raise exception 'INVALID_PHONE' using errcode='22023';
  end if;
  select * into u from auth.users where email=lower(p_email);
  if not found then
    raise exception 'PHONE_USER_NOT_FOUND' using errcode='P0002';
  end if;
  -- The number stored on the identity must be the one the request claims; a mismatch
  -- means a misconfigured caller and must fail closed.
  if coalesce(u.raw_user_meta_data->>'phone','')<>p_phone then
    raise exception 'PHONE_MISMATCH' using errcode='P0002';
  end if;

  -- A confirmed email identity is active from the start: no activation gate, no expiry.
  insert into easy_private.accounts(user_id,display_name,role,active,must_change_password,activation_expires_at)
    values(u.id,'我','member',true,false,null)
    on conflict(user_id) do nothing;
  created_account := found;

  select coalesce(max(seq),0)+1 into next_seq
    from easy_private.account_items where owner_id=u.id;
  insert into easy_private.account_items(owner_id,kind,item_id,payload,deleted,seq,updated_at)
    values(u.id,'profile',u.id::text,
      jsonb_build_object('id',u.id::text,'name','我','planTemplate',''),
      false,next_seq,clock_timestamp())
    on conflict(owner_id,kind,item_id) do nothing;
  created_profile := found;

  return jsonb_build_object('user_id',u.id,
    'account_created',created_account,'profile_created',created_profile);
end
$$;
revoke all on function easy_private.phone_signup_finalize(text,text) from public,anon,authenticated,service_role;
grant usage on schema easy_private to service_role;
grant execute on function easy_private.phone_signup_finalize(text,text) to service_role;

-- Invoker wrapper keeps the privileged implementation out of the exposed schema,
-- same pattern as easy_v2_activation_begin/finish.
create or replace function public.easy_v2_phone_signup_finalize(p_email text,p_phone text) returns jsonb
language sql security invoker set search_path='' as $$
  select easy_private.phone_signup_finalize(p_email,p_phone)
$$;
revoke all on function public.easy_v2_phone_signup_finalize(text,text) from public,anon,authenticated,service_role;
grant execute on function public.easy_v2_phone_signup_finalize(text,text) to service_role;

-- Phone-auth identities have no auth.users.phone; their number lives in
-- raw_user_meta_data, so the owner view must mask from there too.
create or replace function public.easy_v2_admin_users() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not easy_private.current_session() or not easy_private.is_owner(auth.uid()) or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'not authorized' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'name',a.display_name,
    'role',a.role,'active',a.active,'created_at',a.created_at,
    'phone_mask',case when length(coalesce(nullif(u.phone,''),u.raw_user_meta_data->>'phone'))>=4
      then '***'||right(coalesce(nullif(u.phone,''),u.raw_user_meta_data->>'phone'),4) else null end)
    order by a.created_at), '[]'::jsonb) from easy_private.accounts a join auth.users u on u.id=a.user_id);
end
$$;
revoke all on function public.easy_v2_admin_users() from public,anon;
grant execute on function public.easy_v2_admin_users() to authenticated;

commit;
