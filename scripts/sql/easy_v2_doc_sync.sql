-- Easy Pro 统一底座：账户状态文档同步（每个账户一份，rev + 冲突 409）。
--
-- 状态：**尚未在生产执行**。执行前必须由所有者完成：管理员评审、独立备份、在演练库演练、
-- 冲突测试与回滚演练。这是高风险迁移，代理不得自行执行。
--
-- 与旧表互不干扰：
--   · 旧客户端继续读写 easy_private.account_items（easy_v2_pull / easy_v2_push），本文件不动它；
--   · 新客户端只读旧表（登录时把账户历史读出来），新数据只写本表；
--   · 因此切换期两套客户端可以并存，任何一边出问题都能单独回退。
--
-- 客户端：frontend/src/lib/easy-account-doc.js（没部署时探测如实回答「未部署」，继续本机保存）。
-- 合并规则在客户端（lib/sync-merge.js：字段级盖章、能无损合并的自动合并；真冲突保留双方版本）。
-- 服务端只负责：归属（auth.uid()）、修订（rev）、基线不符即拒绝（40001）、大小上限。
--
-- 回滚（同样需要评审）：
--   drop function if exists public.easy_v2_doc_push(bigint, jsonb);
--   drop function if exists public.easy_v2_doc_pull();
--   drop table if exists easy_private.profile_documents;
begin;

create table if not exists easy_private.profile_documents(
  owner_id uuid primary key references easy_private.accounts(user_id),
  rev bigint not null default 0,
  state jsonb,
  updated_at timestamptz not null default now()
);
alter table easy_private.profile_documents enable row level security;
revoke all on easy_private.profile_documents from public, anon, authenticated, service_role;

-- 拉：没有文档就是 rev 0 / state null（第一次推送用基线 0）。
create or replace function public.easy_v2_doc_pull() returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); d easy_private.profile_documents%rowtype;
begin
  if u is null or not coalesce(easy_private.caller_ready(), false) then
    raise exception 'ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  select * into d from easy_private.profile_documents where owner_id = u;
  if not found then
    return jsonb_build_object('owner_id', u, 'rev', 0, 'state', null, 'updated_at', null);
  end if;
  return jsonb_build_object('owner_id', u, 'rev', d.rev, 'state', d.state, 'updated_at', d.updated_at);
end $$;
revoke all on function public.easy_v2_doc_pull() from public, anon, authenticated, service_role;
grant execute on function public.easy_v2_doc_pull() to authenticated;

-- 推：基线修订不符一律拒绝（40001），服务端不做任何自动合并、不覆盖。
create or replace function public.easy_v2_doc_push(p_base_rev bigint, p_state jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); cur bigint; next_rev bigint;
begin
  if u is null or not coalesce(easy_private.caller_ready(), false) then
    raise exception 'ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' then
    raise exception 'INVALID_STATE' using errcode='22023';
  end if;
  if octet_length(p_state::text) > 8388608 then
    raise exception 'STATE_TOO_LARGE' using errcode='22023';
  end if;
  if p_state ? 'owner_id' or p_state ? 'user_id' then
    raise exception 'OWNER_FIELD_FORBIDDEN' using errcode='22023';
  end if;
  perform 1 from easy_private.accounts where user_id = u for update;
  if not coalesce(easy_private.caller_ready(), false) then
    raise exception 'ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  select rev into cur from easy_private.profile_documents where owner_id = u for update;
  if cur is null then
    if coalesce(p_base_rev, 0) <> 0 then
      raise exception 'SYNC_CONFLICT' using errcode='40001';
    end if;
    insert into easy_private.profile_documents(owner_id, rev, state, updated_at)
      values (u, 1, p_state, clock_timestamp());
    return jsonb_build_object('owner_id', u, 'rev', 1);
  end if;
  if p_base_rev is null or p_base_rev <> cur then
    raise exception 'SYNC_CONFLICT' using errcode='40001';
  end if;
  next_rev := cur + 1;
  update easy_private.profile_documents
     set rev = next_rev, state = p_state, updated_at = clock_timestamp()
   where owner_id = u;
  return jsonb_build_object('owner_id', u, 'rev', next_rev);
end $$;
revoke all on function public.easy_v2_doc_push(bigint, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.easy_v2_doc_push(bigint, jsonb) to authenticated;

commit;
