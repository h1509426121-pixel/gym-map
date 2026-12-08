-- STAGING ONLY. Not in the auto-applied migration directory.
-- Existing gym_pull/gym_push and data are deliberately untouched until inspected.
begin;
create schema if not exists easy_private;
revoke all on schema easy_private from public, anon, authenticated;
create table easy_private.accounts (
  user_id uuid primary key references auth.users(id),
  display_name text not null check (char_length(trim(display_name)) between 1 and 40),
  legacy_profile_id text unique,
  role text not null default 'member' check(role in ('owner','member')),
  active boolean not null default true,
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
create table easy_private.audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references easy_private.accounts(user_id),
  target_id uuid not null references easy_private.accounts(user_id),
  action text not null check(action in ('partner_grant','partner_revoke','suspend','restore')),
  happened_at timestamptz not null default now()
);
alter table easy_private.accounts enable row level security;
alter table easy_private.partner_grants enable row level security;
alter table easy_private.audit enable row level security;
revoke all on all tables in schema easy_private from public, anon, authenticated;

create function easy_private.is_active(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from easy_private.accounts a where a.user_id=p_user and a.active)
$$;
create function easy_private.is_owner(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from easy_private.accounts a where a.user_id=p_user and a.active and a.role='owner')
$$;
create function easy_private.can_record(p_subject uuid, p_recorder uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select easy_private.is_active(p_subject) and easy_private.is_active(p_recorder)
    and (p_subject=p_recorder or exists(select 1 from easy_private.partner_grants g
    where g.subject_id=p_subject and g.recorder_id=p_recorder))
$$;
revoke all on all functions in schema easy_private from public, anon, authenticated;

create function public.easy_v2_me() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('user_id',a.user_id,'name',a.display_name,'role',a.role,
    'legacy_profile_id',a.legacy_profile_id)
  from easy_private.accounts a where a.user_id=auth.uid() and a.active
$$;
create function public.easy_v2_partners() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not easy_private.is_active(auth.uid()) then raise exception 'not authorized' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'name',a.display_name,
    'can_record_for',exists(select 1 from easy_private.partner_grants g where g.subject_id=a.user_id and g.recorder_id=auth.uid()),
    'can_record_for_me',exists(select 1 from easy_private.partner_grants g where g.recorder_id=a.user_id and g.subject_id=auth.uid())) order by a.display_name), '[]'::jsonb)
    from easy_private.accounts a where a.active and a.user_id<>auth.uid()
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
  if not easy_private.is_active(actor) or p_partner is null or actor=p_partner or p_allow is null then
    raise exception 'not authorized' using errcode='42501';
  end if;
  if p_allow then
    if not easy_private.is_active(p_partner) then raise exception 'not authorized' using errcode='42501'; end if;
    insert into easy_private.partner_grants(subject_id,recorder_id) values(actor,p_partner) on conflict do nothing;
  else
    delete from easy_private.partner_grants where subject_id=actor and recorder_id=p_partner;
    if not found then return; end if;
  end if;
  insert into easy_private.audit(actor_id,target_id,action) values(actor,p_partner,
    case when p_allow then 'partner_grant' else 'partner_revoke' end);
end
$$;
create function public.easy_v2_admin_users() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not easy_private.is_owner(auth.uid()) then raise exception 'not authorized' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'name',a.display_name,
    'role',a.role,'active',a.active,'created_at',a.created_at,
    'phone_mask',case when length(u.phone)>=4 then '***'||right(u.phone,4) else null end)
    order by a.created_at), '[]'::jsonb) from easy_private.accounts a join auth.users u on u.id=a.user_id);
end
$$;
-- AAL2 is an additional gate for sensitive owner operations. Enrollment is a
-- required deployment step; phone OTP alone is not a substitute.
create function public.easy_v2_admin_set_active(p_user uuid,p_active boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not easy_private.is_owner(actor) or coalesce(auth.jwt()->>'aal','')<>'aal2'
    or p_user is null or p_user=actor or p_active is null then
    raise exception 'not authorized' using errcode='42501';
  end if;
  update easy_private.accounts set active=p_active where user_id=p_user and role='member';
  if not found then raise exception 'not authorized' using errcode='42501'; end if;
  if not p_active then delete from easy_private.partner_grants where subject_id=p_user or recorder_id=p_user; end if;
  insert into easy_private.audit(actor_id,target_id,action) values(actor,p_user,
    case when p_active then 'restore' else 'suspend' end);
end
$$;
revoke all on function public.easy_v2_me() from public, anon;
revoke all on function public.easy_v2_partners() from public, anon;
revoke all on function public.easy_v2_partner_set(uuid,boolean) from public, anon;
revoke all on function public.easy_v2_admin_users() from public, anon;
revoke all on function public.easy_v2_admin_set_active(uuid,boolean) from public, anon;
grant execute on function public.easy_v2_me(),public.easy_v2_partners(),
 public.easy_v2_partner_set(uuid,boolean),public.easy_v2_admin_users(),
 public.easy_v2_admin_set_active(uuid,boolean) to authenticated;
commit;
