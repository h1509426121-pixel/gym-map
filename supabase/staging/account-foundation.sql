-- Applied additive foundation on 2026-12-08 in existing gym-map database.
-- Does not enable account cutover or modify legacy rows. Do not reapply blindly.
begin;
create schema if not exists easy_private;
revoke all on schema easy_private from public, anon, authenticated;
create table easy_private.accounts (
  user_id uuid primary key references auth.users(id),
  display_name text not null check (char_length(trim(display_name)) between 1 and 40),
  legacy_profile_id text unique,
  role text not null default 'member' check(role in ('owner','member')),
  active boolean not null default true,
  must_change_password boolean not null default true,
  activation_expires_at timestamptz,
  constraint pending_activation_requires_expiry check (not must_change_password or activation_expires_at is not null),
  created_at timestamptz not null default now()
);
create unique index easy_single_owner on easy_private.accounts(role) where role='owner';
create table easy_private.partner_grants (
  subject_id uuid not null references easy_private.accounts(user_id),
  recorder_id uuid not null references easy_private.accounts(user_id),
  created_at timestamptz not null default now(),
  primary key(subject_id,recorder_id),
  check(subject_id<>recorder_id)
);
create table easy_private.partner_invites (
  token_hash bytea primary key,
  subject_id uuid not null references easy_private.accounts(user_id),
  expires_at timestamptz not null
);
-- Point-in-time recovery copy inside the existing database. Not an offsite backup.
create table easy_private.legacy_snapshot_20261208 as
  select * from public.gym_items;
alter table easy_private.legacy_snapshot_20261208 enable row level security;
revoke all on table easy_private.legacy_snapshot_20261208 from public, anon, authenticated, service_role;
create table easy_private.audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references easy_private.accounts(user_id),
  target_id uuid not null references easy_private.accounts(user_id),
  action text not null check(action in ('partner_grant','partner_accept','partner_revoke','suspend','restore')),
  happened_at timestamptz not null default now()
);
alter table easy_private.accounts enable row level security;
alter table easy_private.partner_grants enable row level security;
alter table easy_private.audit enable row level security;
alter table easy_private.partner_invites enable row level security;
revoke all on all tables in schema easy_private from public, anon, authenticated, service_role;
revoke all on all sequences in schema easy_private from public, anon, authenticated, service_role;

create function easy_private.is_active(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from easy_private.accounts a where a.user_id=p_user and a.active and not a.must_change_password)
$$;
create function easy_private.is_owner(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from easy_private.accounts a where a.user_id=p_user and a.active and not a.must_change_password and a.role='owner')
$$;
create function easy_private.can_record(p_subject uuid, p_recorder uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select easy_private.is_active(p_subject) and easy_private.is_active(p_recorder)
    and (p_subject=p_recorder or exists(select 1 from easy_private.partner_grants g
    where g.subject_id=p_subject and g.recorder_id=p_recorder))
$$;
-- Validate against the actual hosted Auth schema in staging before deployment.
-- Prevent old JWTs from accessing private interfaces after session revocation.
create function easy_private.current_session() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.sessions s
    where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
      and (s.not_after is null or s.not_after>now()))
$$;
create function easy_private.caller_ready() returns boolean
language sql stable security definer set search_path='' as $$
  select easy_private.current_session() and easy_private.is_active(auth.uid())
$$;
revoke all on all functions in schema easy_private from public, anon, authenticated;

create function public.easy_v2_me() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('user_id',a.user_id,'name',a.display_name,'role',a.role,
    'legacy_profile_id',a.legacy_profile_id,'must_change_password',a.must_change_password,'activation_expired',a.must_change_password and a.activation_expires_at<=now())
  from easy_private.accounts a where a.user_id=auth.uid() and a.active and easy_private.current_session()
$$;
create function public.easy_v2_partners() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not easy_private.caller_ready() then raise exception 'not authorized' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'name',a.display_name,
    'can_record_for',exists(select 1 from easy_private.partner_grants g where g.subject_id=a.user_id and g.recorder_id=auth.uid()),
    'can_record_for_me',exists(select 1 from easy_private.partner_grants g where g.recorder_id=a.user_id and g.subject_id=auth.uid())) order by a.display_name), '[]'::jsonb)
    from easy_private.accounts a where a.active and not a.must_change_password and a.user_id<>auth.uid()
    and exists(select 1 from easy_private.partner_grants g where
      (g.subject_id=a.user_id and g.recorder_id=auth.uid()) or
      (g.recorder_id=a.user_id and g.subject_id=auth.uid())));
end
$$;
-- The caller can grant access ONLY to their own training data.
-- Pairing target must be a separately verified existing member UUID (not a public directory).
create function public.easy_v2_partner_set(p_partner uuid, p_allow boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not easy_private.caller_ready() or p_partner is null or actor=p_partner or p_allow is null then
    raise exception 'not authorized' using errcode='42501';
  end if;
  -- Grant creation requires the subject's one-time invite and acceptance.
  if p_allow then raise exception 'use partner invite' using errcode='42501'; end if;
  perform 1 from easy_private.accounts where user_id=actor for update;
  if not easy_private.caller_ready() then raise exception 'not authorized' using errcode='42501'; end if;
  delete from easy_private.partner_invites where subject_id=actor;
  delete from easy_private.partner_grants where subject_id=actor and recorder_id=p_partner;
  if not found then return; end if;
  insert into easy_private.audit(actor_id,target_id,action) values(actor,p_partner,
    case when p_allow then 'partner_grant' else 'partner_revoke' end);
end
$$;
create function public.easy_v2_admin_users() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not easy_private.current_session() or not easy_private.is_owner(auth.uid()) or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'not authorized' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'name',a.display_name,
    'role',a.role,'active',a.active,'created_at',a.created_at,
    'phone_mask',case when length(u.phone)>=4 then '***'||right(u.phone,4) else null end)
    order by a.created_at), '[]'::jsonb) from easy_private.accounts a join auth.users u on u.id=a.user_id);
end
$$;
-- AAL2 is an additional gate for sensitive owner operations. Enrollment is a
-- required deployment step; a password alone is not a substitute.
create function public.easy_v2_admin_set_active(p_user uuid,p_active boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not easy_private.current_session() or not easy_private.is_owner(actor) or coalesce(auth.jwt()->>'aal','')<>'aal2'
    or p_user is null or p_user=actor or p_active is null then
    raise exception 'not authorized' using errcode='42501';
  end if;
  update easy_private.accounts set active=p_active where user_id=p_user and role='member';
  if not found then raise exception 'not authorized' using errcode='42501'; end if;
  if not p_active then
    -- Do not let a suspended user's prior refresh tokens resume after restore.
    delete from auth.sessions where user_id=p_user;
    delete from easy_private.partner_grants where subject_id=p_user or recorder_id=p_user;
    delete from easy_private.partner_invites where subject_id=p_user;
  end if;
  insert into easy_private.audit(actor_id,target_id,action) values(actor,p_user,
    case when p_active then 'restore' else 'suspend' end);
end
$$;
-- A subject explicitly creates a one-time invite allowing the recipient to
-- record for the subject. Accepting cannot grant the subject access in reverse.
create function public.easy_v2_partner_invite() returns text
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
  token text:=gen_random_uuid()::text||gen_random_uuid()::text;
begin
  if not easy_private.caller_ready() then raise exception 'not authorized' using errcode='42501'; end if;
  -- Serialize invitations for this account and retain at most one.
  perform 1 from easy_private.accounts where user_id=actor for update;
  if not easy_private.caller_ready() then raise exception 'not authorized' using errcode='42501'; end if;
  delete from easy_private.partner_invites where subject_id=actor;
  insert into easy_private.partner_invites values(sha256(convert_to(token,'UTF8')),actor,now()+interval '10 minutes');
  return token;
end
$$;
create function public.easy_v2_partner_accept(p_token text) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
  subject uuid;
begin
  if not easy_private.caller_ready() or p_token is null or length(p_token)<>72 then
    raise exception 'invalid invitation' using errcode='42501';
  end if;
  select subject_id into subject from easy_private.partner_invites
    where token_hash=sha256(convert_to(p_token,'UTF8')) and expires_at>now() and subject_id<>actor;
  if subject is null then raise exception 'invalid invitation' using errcode='42501'; end if;
  -- Lock in canonical order so acceptance cannot race account suspension.
  perform 1 from easy_private.accounts where user_id in (actor,subject) order by user_id for update;
  if not easy_private.caller_ready() or not easy_private.is_active(subject) then
    raise exception 'invalid invitation' using errcode='42501';
  end if;
  delete from easy_private.partner_invites
    where token_hash=sha256(convert_to(p_token,'UTF8')) and expires_at>now() and subject_id=subject;
  if not found then raise exception 'invalid invitation' using errcode='42501'; end if;
  insert into easy_private.partner_grants(subject_id,recorder_id) values(subject,actor) on conflict do nothing;
  insert into easy_private.audit(actor_id,target_id,action) values(actor,subject,'partner_accept');
end
$$;
create function public.easy_v2_partner_cancel() returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not easy_private.caller_ready() then raise exception 'not authorized' using errcode='42501'; end if;
  perform 1 from easy_private.accounts where user_id=actor for update;
  if not easy_private.caller_ready() then raise exception 'not authorized' using errcode='42501'; end if;
  delete from easy_private.partner_invites where subject_id=actor;
end
$$;
revoke all on function public.easy_v2_partner_invite(),public.easy_v2_partner_accept(text),public.easy_v2_partner_cancel() from public, anon;
grant execute on function public.easy_v2_partner_invite(),public.easy_v2_partner_accept(text),public.easy_v2_partner_cancel() to authenticated;
revoke all on function public.easy_v2_me() from public, anon;
revoke all on function public.easy_v2_partners() from public, anon;
revoke all on function public.easy_v2_partner_set(uuid,boolean) from public, anon;
revoke all on function public.easy_v2_admin_users() from public, anon;
revoke all on function public.easy_v2_admin_set_active(uuid,boolean) from public, anon;
grant execute on function public.easy_v2_me(),public.easy_v2_partners(),
 public.easy_v2_partner_set(uuid,boolean),public.easy_v2_admin_users(),
 public.easy_v2_admin_set_active(uuid,boolean) to authenticated;
commit;
