-- Server-only activation coordinator. Passwords never enter these tables.
-- A failed/uncertain password update leaves the account blocked; an operator
-- must inspect and reset a stuck activation, never automatically reopen it.
create table easy_private.activation_jobs(
  user_id uuid primary key references easy_private.accounts(user_id),
  job_id uuid not null unique,
  session_id uuid not null,
  started_at timestamptz not null default now(),
  old_password_digest bytea not null
);
alter table easy_private.activation_jobs enable row level security;
revoke all on easy_private.activation_jobs from public,anon,authenticated,service_role;

create function easy_private.activation_begin(p_user uuid,p_session uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare a easy_private.accounts%rowtype; job uuid:=gen_random_uuid(); digest bytea;
begin
  select * into a from easy_private.accounts where user_id=p_user for update;
  if not found or not a.active or not a.must_change_password or a.activation_expires_at<=now() then
    raise exception 'ACTIVATION_NOT_ALLOWED' using errcode='42501';
  end if;
  if not exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user
    and s.created_at>=now()-interval '15 minutes' and (s.not_after is null or s.not_after>now())) then
    raise exception 'RECENT_SESSION_REQUIRED' using errcode='42501';
  end if;
  select sha256(convert_to(encrypted_password,'UTF8')) into digest from auth.users where id=p_user;
  if digest is null then raise exception 'PASSWORD_NOT_PROVISIONED' using errcode='42501'; end if;
  if exists(select 1 from easy_private.activation_jobs where user_id=p_user) then
    raise exception 'ACTIVATION_IN_PROGRESS_OR_RECOVERY_REQUIRED' using errcode='55000';
  end if;
  insert into easy_private.activation_jobs(user_id,job_id,session_id,old_password_digest) values(p_user,job,p_session,digest);
  return job;
end
$$;

create function easy_private.activation_finish(p_user uuid,p_job uuid) returns void
language plpgsql security definer set search_path='' as $$
declare a easy_private.accounts%rowtype; j easy_private.activation_jobs%rowtype; digest bytea;
begin
  select * into a from easy_private.accounts where user_id=p_user for update;
  if not found or not a.active or not a.must_change_password or a.activation_expires_at<=now() then
    raise exception 'ACTIVATION_NOT_ALLOWED' using errcode='42501';
  end if;
  select * into j from easy_private.activation_jobs where user_id=p_user and job_id=p_job for update;
  if not found or j.started_at<now()-interval '2 minutes' then
    raise exception 'ACTIVATION_JOB_EXPIRED' using errcode='42501';
  end if;
  select sha256(convert_to(encrypted_password,'UTF8')) into digest from auth.users where id=p_user;
  if digest is null or digest=j.old_password_digest then raise exception 'PASSWORD_NOT_CHANGED' using errcode='42501'; end if;
  update easy_private.accounts set must_change_password=false,activation_expires_at=null where user_id=p_user;
  delete from auth.sessions where user_id=p_user;
  delete from easy_private.activation_jobs where user_id=p_user;
end
$$;
revoke all on function easy_private.activation_begin(uuid,uuid),easy_private.activation_finish(uuid,uuid) from public,anon,authenticated,service_role;
grant usage on schema easy_private to service_role;
grant execute on function easy_private.activation_begin(uuid,uuid),easy_private.activation_finish(uuid,uuid) to service_role;
create function public.easy_v2_activation_begin(p_user uuid,p_session uuid) returns uuid
language sql security invoker set search_path='' as $$
  select easy_private.activation_begin(p_user,p_session)
$$;
create function public.easy_v2_activation_finish(p_user uuid,p_job uuid) returns void
language sql security invoker set search_path='' as $$
  select easy_private.activation_finish(p_user,p_job)
$$;
revoke all on function public.easy_v2_activation_begin(uuid,uuid),public.easy_v2_activation_finish(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.easy_v2_activation_begin(uuid,uuid),public.easy_v2_activation_finish(uuid,uuid) to service_role;
