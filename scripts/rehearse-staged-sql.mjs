// 三份**待部署**契约的隔离演练（真实 PostgreSQL，绝不连接生产）：
//   scripts/sql/easy_v2_doc_sync.sql        账户状态文档同步
//   scripts/sql/easy_v2_partner_records.sql 搭子代记投递
//   scripts/sql/easy_v2_partner_link.sql    搭子按数字账号邀请与解除绑定
//
//   node scripts/rehearse-staged-sql.mjs
//
// 演练库只重建「已部署的账户基础」里这三份契约真正依赖的部分（accounts / partner_grants /
// partner_invites / audit / is_active / current_session / caller_ready / can_record，以及已部署的
// easy_v2_partners / easy_v2_partner_set / invite / accept / cancel，列与语义照 2026-12-08 应用的版本），
// 外加 auth 模式下的 uid() / jwt() / sessions / users.email，以及旧客户端路径的替身
// （easy_private.account_items + easy_v2_pull / easy_v2_push）用来证明互不干扰。
//
// 客户端一侧用的是仓库里**真实**的模块：lib/easy-account-auth.js 的请求封装（含 owner_id 守卫与错误
// 映射）、lib/easy-account-doc.js、lib/easy-partner-records.js、lib/easy-partner.js；只把 PostgREST 换成
// 一个直接执行 SQL 的替身。所以这里证明的是「前端与数据库契约一致」，不是三份 SQL 自己能跑。
import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAccountClient } from '../frontend/src/lib/easy-account-auth.js'
import { ACCOUNT_SESSION_KEY } from '../frontend/src/lib/easy-account-config.js'
import { encodeDocument, pushDocument, pullDocument } from '../frontend/src/lib/easy-account-doc.js'
import { createPartnerSet, enqueueRecord, flushOutbox, pullPartnerRecords, mergePartnerRecords, writeCursor } from '../frontend/src/lib/easy-partner-records.js'
import { listPartners, listPartnerLinks, requestPartnerLink, respondPartnerLink, cancelPartnerLink, unlinkPartner } from '../frontend/src/lib/easy-partner.js'

const DOC_SQL = readFileSync(new URL('./sql/easy_v2_doc_sync.sql', import.meta.url), 'utf8')
const PARTNER_SQL = readFileSync(new URL('./sql/easy_v2_partner_records.sql', import.meta.url), 'utf8')
const LINK_SQL = readFileSync(new URL('./sql/easy_v2_partner_link.sql', import.meta.url), 'utf8')
const DOC_ROLLBACK = `drop function if exists public.easy_v2_doc_push(bigint, jsonb);
drop function if exists public.easy_v2_doc_pull();
drop table if exists easy_private.profile_documents;`
const PARTNER_ROLLBACK = `drop function if exists public.easy_v2_partner_record_pull(bigint, integer);
drop function if exists public.easy_v2_partner_record_push(uuid, jsonb);
drop table if exists easy_private.partner_records;`
const LINK_ROLLBACK = `drop function if exists public.easy_v2_partner_unlink(uuid);
drop function if exists public.easy_v2_partner_link_cancel(uuid);
drop function if exists public.easy_v2_partner_link_respond(uuid, boolean);
drop function if exists public.easy_v2_partner_link_list();
drop function if exists public.easy_v2_partner_link_request(text);
drop table if exists easy_private.partner_link_requests;`

// 三个账户：A 是主人，B 是给 A 代记的搭子，C 是无关的人。
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
const EMAIL = { [A]: 'a@rehearsal.invalid', [B]: 'b@rehearsal.invalid', [C]: 'c@rehearsal.invalid' }
const SID = {
  [A]: 'a0000000-0000-4000-8000-000000000001',
  [B]: 'b0000000-0000-4000-8000-000000000002',
  [C]: 'c0000000-0000-4000-8000-000000000003',
}
const TOKENS = { 'tok-A': { uid: A, sid: SID[A] }, 'tok-B': { uid: B, sid: SID[B] }, 'tok-C': { uid: C, sid: SID[C] } }

const BOOT = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create table auth.users(id uuid primary key, email text);
create table auth.sessions(id uuid primary key, user_id uuid not null references auth.users(id), not_after timestamptz);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
grant usage on schema auth to anon, authenticated, service_role;

create schema easy_private;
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
create table easy_private.audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references easy_private.accounts(user_id),
  target_id uuid not null references easy_private.accounts(user_id),
  action text not null check(action in ('partner_grant','partner_accept','partner_revoke','suspend','restore')),
  happened_at timestamptz not null default now()
);
alter table easy_private.accounts enable row level security;
alter table easy_private.partner_grants enable row level security;
alter table easy_private.partner_invites enable row level security;
alter table easy_private.audit enable row level security;
revoke all on all tables in schema easy_private from public, anon, authenticated, service_role;
create function easy_private.is_active(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from easy_private.accounts a where a.user_id=p_user and a.active and not a.must_change_password)
$$;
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
create function easy_private.can_record(p_subject uuid, p_recorder uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select easy_private.is_active(p_subject) and easy_private.is_active(p_recorder)
    and (p_subject=p_recorder or exists(select 1 from easy_private.partner_grants g
    where g.subject_id=p_subject and g.recorder_id=p_recorder))
$$;
revoke all on all functions in schema easy_private from public, anon, authenticated;

-- 已部署的搭子接口（照 2026-12-08 应用的版本）：关系就是一行授权，授权只能由邀请码 + 接受建立。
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
create function public.easy_v2_partner_set(p_partner uuid, p_allow boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not easy_private.caller_ready() or p_partner is null or actor=p_partner or p_allow is null then
    raise exception 'not authorized' using errcode='42501';
  end if;
  if p_allow then raise exception 'use partner invite' using errcode='42501'; end if;
  perform 1 from easy_private.accounts where user_id=actor for update;
  if not easy_private.caller_ready() then raise exception 'not authorized' using errcode='42501'; end if;
  delete from easy_private.partner_invites where subject_id=actor;
  delete from easy_private.partner_grants where subject_id=actor and recorder_id=p_partner;
  if not found then return; end if;
  insert into easy_private.audit(actor_id,target_id,action) values(actor,p_partner,'partner_revoke');
end
$$;
create function public.easy_v2_partner_invite() returns text
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
  token text:=gen_random_uuid()::text||gen_random_uuid()::text;
begin
  if not easy_private.caller_ready() then raise exception 'not authorized' using errcode='42501'; end if;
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
revoke all on function public.easy_v2_partners(),public.easy_v2_partner_set(uuid,boolean),
  public.easy_v2_partner_invite(),public.easy_v2_partner_accept(text),public.easy_v2_partner_cancel() from public, anon;
grant execute on function public.easy_v2_partners(),public.easy_v2_partner_set(uuid,boolean),
  public.easy_v2_partner_invite(),public.easy_v2_partner_accept(text),public.easy_v2_partner_cancel() to authenticated;

-- 旧客户端路径的替身：这两份契约都不许碰它。
create table easy_private.account_items(
  owner_id uuid not null references easy_private.accounts(user_id),
  item_id text not null,
  payload jsonb not null,
  primary key(owner_id, item_id)
);
revoke all on easy_private.account_items from public, anon, authenticated, service_role;
create or replace function public.easy_v2_pull(p_since bigint, p_limit integer) returns jsonb
language sql security definer set search_path='' as $$ select coalesce(jsonb_agg(payload), '[]'::jsonb) from easy_private.account_items $$;
create or replace function public.easy_v2_push(p_ops jsonb) returns jsonb
language sql security definer set search_path='' as $$ select jsonb_build_object('ok', true) $$;
revoke all on function public.easy_v2_pull(bigint, integer) from public, anon, authenticated, service_role;
grant execute on function public.easy_v2_pull(bigint, integer) to authenticated;
revoke all on function public.easy_v2_push(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.easy_v2_push(jsonb) to authenticated;

-- 只存在于演练库的接口：用来证明「owner_id 必须是调用者本人」的守卫对本人数据接口仍然生效。
create or replace function public.rehearsal_other_owner() returns jsonb
language sql security definer set search_path='' as $$ select jsonb_build_object('owner_id', '${B}') $$;
revoke all on function public.rehearsal_other_owner() from public, anon, authenticated, service_role;
grant execute on function public.rehearsal_other_owner() to authenticated;

insert into auth.users(id, email) values ('${A}','${EMAIL[A]}'),('${B}','${EMAIL[B]}'),('${C}','${EMAIL[C]}');
insert into auth.sessions(id,user_id) values ('${SID[A]}','${A}'),('${SID[B]}','${B}'),('${SID[C]}','${C}');
insert into easy_private.accounts(user_id, display_name, must_change_password) values
  ('${A}','何',false),('${B}','玉',false),('${C}','路人',false);
insert into easy_private.partner_grants(subject_id, recorder_id) values ('${A}','${B}');
insert into easy_private.account_items(owner_id,item_id,payload) values
  ('${A}','i1','{"w":80}'),('${A}','i2','{"w":85}');
`

const PRIVS = `select
  has_function_privilege('anon','public.easy_v2_doc_pull()','EXECUTE') as anon_doc_pull,
  has_function_privilege('authenticated','public.easy_v2_doc_pull()','EXECUTE') as auth_doc_pull,
  has_function_privilege('service_role','public.easy_v2_doc_pull()','EXECUTE') as service_doc_pull,
  has_function_privilege('anon','public.easy_v2_doc_push(bigint,jsonb)','EXECUTE') as anon_doc_push,
  has_function_privilege('authenticated','public.easy_v2_doc_push(bigint,jsonb)','EXECUTE') as auth_doc_push,
  has_function_privilege('service_role','public.easy_v2_doc_push(bigint,jsonb)','EXECUTE') as service_doc_push,
  has_function_privilege('anon','public.easy_v2_partner_record_push(uuid,jsonb)','EXECUTE') as anon_rec_push,
  has_function_privilege('authenticated','public.easy_v2_partner_record_push(uuid,jsonb)','EXECUTE') as auth_rec_push,
  has_function_privilege('service_role','public.easy_v2_partner_record_push(uuid,jsonb)','EXECUTE') as service_rec_push,
  has_function_privilege('anon','public.easy_v2_partner_record_pull(bigint,integer)','EXECUTE') as anon_rec_pull,
  has_function_privilege('authenticated','public.easy_v2_partner_record_pull(bigint,integer)','EXECUTE') as auth_rec_pull,
  has_function_privilege('service_role','public.easy_v2_partner_record_pull(bigint,integer)','EXECUTE') as service_rec_pull,
  has_table_privilege('anon','easy_private.profile_documents','SELECT') as anon_doc_table,
  has_table_privilege('authenticated','easy_private.profile_documents','SELECT') as auth_doc_table,
  has_table_privilege('service_role','easy_private.profile_documents','SELECT') as service_doc_table,
  has_table_privilege('anon','easy_private.partner_records','SELECT') as anon_rec_table,
  has_table_privilege('authenticated','easy_private.partner_records','SELECT') as auth_rec_table,
  has_table_privilege('service_role','easy_private.partner_records','SELECT') as service_rec_table,
  (select relrowsecurity from pg_class where oid = 'easy_private.profile_documents'::regclass) as doc_rls,
  (select relrowsecurity from pg_class where oid = 'easy_private.partner_records'::regclass) as rec_rls,
  (select count(*)::int from easy_private.account_items) as old_rows,
  (select coalesce(md5(string_agg(owner_id::text||item_id||payload::text, '|' order by item_id)), 'none') from easy_private.account_items) as old_digest,
  has_function_privilege('authenticated','public.easy_v2_pull(bigint,integer)','EXECUTE') as auth_old_pull,
  has_function_privilege('authenticated','public.easy_v2_push(jsonb)','EXECUTE') as auth_old_push,
  (select count(*)::int from easy_private.partner_records) as rec_rows,
  (select count(*)::int from easy_private.profile_documents) as doc_rows`

const OLD_PATH = `select
  (select count(*)::int from easy_private.account_items) as old_rows,
  (select coalesce(md5(string_agg(owner_id::text||item_id||payload::text, '|' order by item_id)), 'none') from easy_private.account_items) as old_digest,
  has_function_privilege('authenticated','public.easy_v2_pull(bigint,integer)','EXECUTE') as auth_old_pull,
  has_function_privilege('authenticated','public.easy_v2_push(jsonb)','EXECUTE') as auth_old_push`

const DOC_PULL = 'select public.easy_v2_doc_pull() as r'
const DOC_PUSH = 'select public.easy_v2_doc_push($1::bigint, $2::jsonb) as r'
const REC_PUSH = 'select public.easy_v2_partner_record_push($1::uuid, $2::jsonb) as r'
const REC_PULL = 'select public.easy_v2_partner_record_pull($1::bigint, $2::integer) as r'
const LINK_REQUEST = 'select public.easy_v2_partner_link_request($1::text) as r'
const LINK_LIST = 'select public.easy_v2_partner_link_list() as r'
const LINK_RESPOND = 'select public.easy_v2_partner_link_respond($1::uuid, $2::boolean) as r'
const LINK_CANCEL = 'select public.easy_v2_partner_link_cancel($1::uuid) as r'
const UNLINK = 'select public.easy_v2_partner_unlink($1::uuid) as r'
const PARTNERS = 'select public.easy_v2_partners() as r'
const LINK_PRIVS = `select
  has_function_privilege('anon','public.easy_v2_partner_link_request(text)','EXECUTE') as anon_link_request,
  has_function_privilege('authenticated','public.easy_v2_partner_link_request(text)','EXECUTE') as auth_link_request,
  has_function_privilege('service_role','public.easy_v2_partner_link_request(text)','EXECUTE') as service_link_request,
  has_function_privilege('anon','public.easy_v2_partner_link_list()','EXECUTE') as anon_link_list,
  has_function_privilege('authenticated','public.easy_v2_partner_link_list()','EXECUTE') as auth_link_list,
  has_function_privilege('service_role','public.easy_v2_partner_link_list()','EXECUTE') as service_link_list,
  has_function_privilege('anon','public.easy_v2_partner_link_respond(uuid,boolean)','EXECUTE') as anon_link_respond,
  has_function_privilege('authenticated','public.easy_v2_partner_link_respond(uuid,boolean)','EXECUTE') as auth_link_respond,
  has_function_privilege('service_role','public.easy_v2_partner_link_respond(uuid,boolean)','EXECUTE') as service_link_respond,
  has_function_privilege('anon','public.easy_v2_partner_link_cancel(uuid)','EXECUTE') as anon_link_cancel,
  has_function_privilege('authenticated','public.easy_v2_partner_link_cancel(uuid)','EXECUTE') as auth_link_cancel,
  has_function_privilege('service_role','public.easy_v2_partner_link_cancel(uuid)','EXECUTE') as service_link_cancel,
  has_function_privilege('anon','public.easy_v2_partner_unlink(uuid)','EXECUTE') as anon_unlink,
  has_function_privilege('authenticated','public.easy_v2_partner_unlink(uuid)','EXECUTE') as auth_unlink,
  has_function_privilege('service_role','public.easy_v2_partner_unlink(uuid)','EXECUTE') as service_unlink,
  has_table_privilege('anon','easy_private.partner_link_requests','SELECT') as anon_link_table,
  has_table_privilege('authenticated','easy_private.partner_link_requests','SELECT') as auth_link_table,
  has_table_privilege('service_role','easy_private.partner_link_requests','SELECT') as service_link_table,
  (select relrowsecurity from pg_class where oid = 'easy_private.partner_link_requests'::regclass) as link_rls,
  (select count(*)::int from easy_private.partner_link_requests) as link_rows`

let failed = 0
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok ? '' : ' :: ' + detail)) }

const claims = (uid, sessionId) => JSON.stringify({ sub: uid, session_id: sessionId, aal: 'aal1' })

/** 在一个事务里以某个账户（或未登录 / anon）的身份执行；出错就回滚。 */
async function asUser(client, uid, fn, { role = 'authenticated', sessionId = uid ? SID[uid] : '' } = {}) {
  await client.query('begin')
  try {
    await client.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [uid ?? '', claims(uid, sessionId)])
    await client.query('set local role ' + role)
    const out = await fn(client)
    await client.query('commit')
    return out
  } catch (error) {
    await client.query('rollback').catch(() => {})
    throw error
  }
}

/** 以某个账户调用一条 SQL：成功返回 { ok:true, row }，服务端拒绝返回 { ok:false, code, message }。 */
async function callAs(client, uid, sql, params = [], opts) {
  try {
    const row = await asUser(client, uid, c => c.query(sql, params).then(r => r.rows[0]), opts)
    return { ok: true, row }
  } catch (error) {
    return { ok: false, code: error?.code, message: String(error?.message ?? error) }
  }
}

const memoryStorage = () => {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: k => { m.delete(k) } }
}

/** jsonb 不保留键序：比较内容时按键排序后再比。 */
const canon = v => {
  if (Array.isArray(v)) return v.map(canon)
  if (!v || typeof v !== 'object') return v
  const out = {}
  for (const k of Object.keys(v).sort()) out[k] = canon(v[k])
  return out
}
const sameJson = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b))

/** PostgREST 的替身：把请求直接变成一次 SQL 调用。错误按 PostgREST 的做法把 SQLSTATE 放进 body.code；
 *  HTTP 状态取最保守的假设（40001 不映射成 409，客户端必须只靠 body.code 认出冲突）。 */
function makeFetch(pg, revoked) {
  const ARGS = {
    easy_v2_doc_pull: { sql: DOC_PULL, params: () => [] },
    easy_v2_doc_push: { sql: DOC_PUSH, params: p => [p.p_base_rev ?? 0, p.p_state === undefined ? null : JSON.stringify(p.p_state)] },
    easy_v2_partner_record_push: { sql: REC_PUSH, params: p => [p.p_owner, p.p_records === undefined ? null : JSON.stringify(p.p_records)] },
    easy_v2_partner_record_pull: { sql: REC_PULL, params: p => [p.p_since_seq ?? 0, p.p_limit ?? 200] },
    easy_v2_partners: { sql: PARTNERS, params: () => [] },
    easy_v2_partner_link_request: { sql: LINK_REQUEST, params: p => [p.p_email ?? null] },
    easy_v2_partner_link_list: { sql: LINK_LIST, params: () => [] },
    easy_v2_partner_link_respond: { sql: LINK_RESPOND, params: p => [p.p_request ?? null, p.p_accept === true] },
    easy_v2_partner_link_cancel: { sql: LINK_CANCEL, params: p => [p.p_request ?? null] },
    easy_v2_partner_unlink: { sql: UNLINK, params: p => [p.p_partner ?? null] },
    rehearsal_other_owner: { sql: 'select public.rehearsal_other_owner() as r', params: () => [] },
  }
  const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) })
  return async (url, init = {}) => {
    const u = new URL(url)
    const token = String(init.headers?.Authorization ?? '').replace(/^Bearer\s+/, '')
    const who = TOKENS[token]
    if (u.pathname === '/auth/v1/user') {
      if (!who || revoked.has(token)) return reply(401, { message: 'invalid JWT' })
      return reply(200, { id: who.uid, email: '' })
    }
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      const name = u.pathname.slice('/rest/v1/rpc/'.length)
      const args = ARGS[name]
      if (!args) return reply(404, { code: 'PGRST202', message: 'Could not find the function ' + name })
      if (!who || revoked.has(token)) return reply(401, { message: 'invalid JWT' })
      const params = init.body ? JSON.parse(init.body) : {}
      try {
        const row = await asUser(pg, who.uid, c => c.query(args.sql, args.params(params)).then(r => r.rows[0]), { sessionId: who.sid })
        return reply(200, row.r)
      } catch (error) {
        const status = error?.code === '42501' ? 403 : error?.code === '22023' ? 400 : 500
        return reply(status, { code: error?.code, message: String(error?.message ?? error), details: null, hint: null })
      }
    }
    return reply(404, { code: 'PGRST202', message: 'not found' })
  }
}

let DIR, db, pg, pg2
try {
  DIR = await mkdtemp(join(tmpdir(), 'easy-pro-staged-'))
  // 容器里常以 root 运行，而 PostgreSQL 不允许 root 启动：让库去建一个 postgres 系统用户。
  const asRoot = typeof process.getuid === 'function' && process.getuid() === 0
  db = new EmbeddedPostgres({ databaseDir: DIR, user: 'postgres', password: 'postgres', port: 55331 + Math.floor(Math.random() * 500), persistent: false, onLog: () => {}, onError: () => {}, ...(asRoot ? { createPostgresUser: true } : {}) })
  await db.initialise()
  await db.start()
  pg = db.getPgClient()
  await pg.connect()
  pg2 = db.getPgClient()
  await pg2.connect()
  await pg.query(BOOT)

  const privs = async () => (await pg.query(PRIVS)).rows[0]
  const docDigest = async () => (await pg.query(`select coalesce(md5(string_agg(owner_id::text||rev||coalesce(state::text,''), '|' order by owner_id)), 'none') as digest from easy_private.profile_documents`)).rows[0].digest
  const oldSame = (a, b) => a.old_rows === b.old_rows && a.old_digest === b.old_digest && a.auth_old_pull === true && a.auth_old_push === true

  // ── 前置校验：结构不符就拒绝执行，且不建出任何东西 ──────────────────────────────
  const nothingCreated = async () => (await pg.query(`select to_regclass('easy_private.partner_records') as t, to_regprocedure('public.easy_v2_partner_record_push(uuid,jsonb)') as f`)).rows[0]
  await pg.query('alter table easy_private.partner_grants rename column recorder_id to partner_id')
  let refusal = ''
  try { await pg.query(PARTNER_SQL) } catch (error) { refusal = String(error?.message ?? error); await pg.query('rollback') }
  let empty = await nothingCreated()
  check('前置校验：授权表列名不符时拒绝执行', /缺少列/.test(refusal), refusal)
  check('前置校验：被拒绝时不建表也不建函数', empty.t === null && empty.f === null, JSON.stringify(empty))
  await pg.query('alter table easy_private.partner_grants rename column partner_id to recorder_id')

  await pg.query('alter function easy_private.can_record(uuid,uuid) rename to can_record_disabled')
  refusal = ''
  try { await pg.query(PARTNER_SQL) } catch (error) { refusal = String(error?.message ?? error); await pg.query('rollback') }
  empty = await nothingCreated()
  check('前置校验：缺少 can_record 时拒绝执行', /can_record/.test(refusal), refusal)
  check('前置校验：被拒绝时不建表也不建函数', empty.t === null && empty.f === null, JSON.stringify(empty))
  await pg.query('alter function easy_private.can_record_disabled(uuid,uuid) rename to can_record')

  // 按账号邀请的契约：同样先核对已部署的结构，不符就拒绝，且不建出任何东西。
  const linkNothing = async () => (await pg.query(`select to_regclass('easy_private.partner_link_requests') as t, to_regprocedure('public.easy_v2_partner_link_request(text)') as f`)).rows[0]
  await pg.query('alter table easy_private.partner_grants rename column recorder_id to partner_id')
  refusal = ''
  try { await pg.query(LINK_SQL) } catch (error) { refusal = String(error?.message ?? error); await pg.query('rollback') }
  empty = await linkNothing()
  check('前置校验（按账号邀请）：授权表列名不符时拒绝执行', /缺少列/.test(refusal), refusal)
  check('前置校验（按账号邀请）：被拒绝时不建表也不建函数', empty.t === null && empty.f === null, JSON.stringify(empty))
  await pg.query('alter table easy_private.partner_grants rename column partner_id to recorder_id')

  const emails = (await pg.query('select id, email from auth.users')).rows
  await pg.query('alter table auth.users drop column email')
  refusal = ''
  try { await pg.query(LINK_SQL) } catch (error) { refusal = String(error?.message ?? error); await pg.query('rollback') }
  empty = await linkNothing()
  check('前置校验（按账号邀请）：auth.users 没有 email 列时拒绝执行', /email/.test(refusal), refusal)
  check('前置校验（按账号邀请）：被拒绝时不建表也不建函数', empty.t === null && empty.f === null, JSON.stringify(empty))
  await pg.query('alter table auth.users add column email text')
  for (const row of emails) await pg.query('update auth.users set email = $2 where id = $1', [row.id, row.email])

  // ── 执行三份契约 ────────────────────────────────────────────────────────────────
  const before = (await pg.query(OLD_PATH)).rows[0]
  await pg.query(DOC_SQL)
  await pg.query(PARTNER_SQL)
  await pg.query(LINK_SQL)
  const after = await privs()

  check('权限：anon 不能执行任何一个新接口', !after.anon_doc_pull && !after.anon_doc_push && !after.anon_rec_push && !after.anon_rec_pull, JSON.stringify(after))
  check('权限：service_role 也不能执行', !after.service_doc_pull && !after.service_doc_push && !after.service_rec_push && !after.service_rec_pull, JSON.stringify(after))
  check('权限：authenticated 可以执行四个接口', after.auth_doc_pull && after.auth_doc_push && after.auth_rec_push && after.auth_rec_pull, JSON.stringify(after))
  check('权限：两张新表对四个角色都没有表级权限，且已开启行级安全', !after.anon_doc_table && !after.auth_doc_table && !after.service_doc_table && !after.anon_rec_table && !after.auth_rec_table && !after.service_rec_table && after.doc_rls === true && after.rec_rls === true, JSON.stringify(after))
  check('旧路径：旧表与旧接口的授权没有变化', oldSame(before, after), JSON.stringify({ before, after }))

  // ── 文档同步：身份门槛 ──────────────────────────────────────────────────────────
  let r = await callAs(pg, null, DOC_PULL)
  check('文档同步：未登录被拒绝', !r.ok && r.message === 'ACCOUNT_REQUIRED' && r.code === '42501', JSON.stringify(r))
  r = await callAs(pg, A, DOC_PULL, [], { role: 'anon' })
  check('文档同步：anon 调用被拒绝', !r.ok && r.code === '42501', JSON.stringify(r))
  await pg.query('delete from auth.sessions where user_id = $1', [A])
  r = await callAs(pg, A, DOC_PULL)
  check('文档同步：会话被吊销后被拒绝', !r.ok && r.message === 'ACCOUNT_REQUIRED', JSON.stringify(r))
  await pg.query('insert into auth.sessions(id,user_id) values ($1,$2)', [SID[A], A])
  await pg.query('update easy_private.accounts set must_change_password = true, activation_expires_at = now() + interval \'1 day\' where user_id = $1', [A])
  r = await callAs(pg, A, DOC_PULL)
  check('文档同步：账户未激活时被拒绝', !r.ok && r.message === 'ACCOUNT_REQUIRED', JSON.stringify(r))
  await pg.query('update easy_private.accounts set must_change_password = false, activation_expires_at = null where user_id = $1', [A])

  // ── 文档同步：修订、冲突与校验 ──────────────────────────────────────────────────
  r = await callAs(pg, A, DOC_PULL)
  check('文档同步：没有文档时拉取返回 rev 0 / state null', r.ok && r.row.r.rev === 0 && r.row.r.state === null && r.row.r.owner_id === A, JSON.stringify(r))
  const state1 = { v: 1, state: { workouts: [{ id: 'w1', d: '2026-12-10' }] } }
  r = await callAs(pg, A, DOC_PUSH, [0, JSON.stringify(state1)])
  check('文档同步：基线 0 首次推送得到 rev 1', r.ok && r.row.r.rev === 1 && r.row.r.owner_id === A, JSON.stringify(r))
  r = await callAs(pg, A, DOC_PULL)
  check('文档同步：拉回的内容与推上去的一致', r.ok && r.row.r.rev === 1 && sameJson(r.row.r.state, state1), JSON.stringify(r))

  const digestBefore = await docDigest()
  r = await callAs(pg, A, DOC_PUSH, [0, JSON.stringify({ v: 1, state: { workouts: [] } })])
  check('文档同步：过期基线被拒绝（40001），不覆盖', !r.ok && r.code === '40001' && r.message === 'SYNC_CONFLICT', JSON.stringify(r))
  check('文档同步：被拒绝的推送没有改动云端文档', (await docDigest()) === digestBefore)

  r = await callAs(pg, A, DOC_PUSH, [1, JSON.stringify({ v: 1, state: { workouts: [{ id: 'w1' }, { id: 'w2' }] } })])
  check('文档同步：正确基线推进到 rev 2', r.ok && r.row.r.rev === 2, JSON.stringify(r))
  const digestRev2 = await docDigest()
  r = await callAs(pg, C, DOC_PUSH, [5, JSON.stringify(state1)])
  check('文档同步：没有文档却带非零基线被拒绝', !r.ok && r.code === '40001', JSON.stringify(r))

  r = await callAs(pg, A, DOC_PUSH, [2, null])
  check('文档同步：空状态被拒绝', !r.ok && r.message === 'INVALID_STATE', JSON.stringify(r))
  r = await callAs(pg, A, DOC_PUSH, [2, JSON.stringify([1, 2, 3])])
  check('文档同步：非对象状态被拒绝', !r.ok && r.message === 'INVALID_STATE', JSON.stringify(r))
  r = await callAs(pg, A, DOC_PUSH, [2, JSON.stringify({ v: 1, state: { pad: 'x'.repeat(9000000) } })])
  check('文档同步：超过 8MB 的状态被拒绝', !r.ok && r.message === 'STATE_TOO_LARGE', JSON.stringify(r))
  r = await callAs(pg, A, DOC_PUSH, [2, JSON.stringify({ owner_id: B, state: {} })])
  check('文档同步：状态顶层带归属字段被拒绝', !r.ok && r.message === 'OWNER_FIELD_FORBIDDEN', JSON.stringify(r))
  check('文档同步：一串非法推送之后云端文档没有变化', (await docDigest()) === digestRev2)

  // ── 文档同步：归属隔离 ──────────────────────────────────────────────────────────
  r = await callAs(pg, B, DOC_PULL)
  check('文档同步：别的账户拉不到这份文档', r.ok && r.row.r.rev === 0 && r.row.r.state === null && r.row.r.owner_id === B, JSON.stringify(r))
  r = await callAs(pg, B, DOC_PUSH, [0, JSON.stringify({ v: 1, state: { mine: true } })])
  const aAfterB = await callAs(pg, A, DOC_PULL)
  check('文档同步：别的账户推送不会动这份文档', r.ok && r.row.r.rev === 1 && aAfterB.ok && aAfterB.row.r.rev === 2, JSON.stringify({ r, aAfterB }))

  // ── 文档同步：并发（两台设备同时基于同一个修订推送）──────────────────────────────
  const base = (await callAs(pg, A, DOC_PULL)).row.r.rev
  await pg.query('begin')
  await pg.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [A, claims(A, SID[A])])
  await pg.query('set local role authenticated')
  const first = await pg.query(DOC_PUSH, [base, JSON.stringify({ v: 1, state: { who: 'first' } })])
  let secondError = null
  const second = pg2.query('begin')
    .then(() => pg2.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [A, claims(A, SID[A])]))
    .then(() => pg2.query('set local role authenticated'))
    .then(() => pg2.query(DOC_PUSH, [base, JSON.stringify({ v: 1, state: { who: 'second' } })]))
    .catch(error => { secondError = error })
  await new Promise(resolve => setTimeout(resolve, 200))
  await pg.query('commit')
  await second.catch(() => {})
  await pg2.query('rollback').catch(() => {})
  const afterRace = await callAs(pg, A, DOC_PULL)
  check('文档同步：并发时先到的成功、后到的被拒绝', first.rows[0].r.rev === base + 1 && secondError?.code === '40001', JSON.stringify({ first: first.rows[0], second: String(secondError?.message) }))
  check('文档同步：并发之后云端是先到的那一份', afterRace.ok && afterRace.row.r.rev === base + 1 && afterRace.row.r.state.state.who === 'first', JSON.stringify(afterRace))

  // ── 文档同步：走真实客户端代码 ──────────────────────────────────────────────────
  const revoked = new Set()
  const fetchImpl = makeFetch(pg, revoked)
  const mkClient = token => {
    const storage = memoryStorage()
    storage.setItem(ACCOUNT_SESSION_KEY, JSON.stringify({ access_token: token, refresh_token: 'ref', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: TOKENS[token].uid, email: '' } }))
    return createAccountClient({ url: 'https://rehearsal.invalid', key: 'rehearsal', fetch: fetchImpl, storage })
  }
  const clientA = mkClient('tok-A')
  const clientB = mkClient('tok-B')
  const clientC = mkClient('tok-C')

  const bigState = { workouts: Array.from({ length: 400 }, (_, i) => ({ id: 'w' + i, d: '2026-12-01', entries: [{ id: 'ex1', sets: [{ w: 80, r: 8, note: 'x'.repeat(40) }] }] })) }
  const encoded = await encodeDocument(bigState)
  const remote = await pullDocument(clientA.rpc, A)
  const pushed = await pushDocument(clientA.rpc, A, { baseRev: remote.rev, state: bigState })
  const back = await pullDocument(clientA.rpc, A)
  check('客户端：大文档走压缩封装，服务端原样保存', encoded.v === 2 && typeof encoded.gz === 'string', JSON.stringify(encoded).slice(0, 80))
  check('客户端：推送成功并拿到新修订', pushed.ok === true && pushed.rev === remote.rev + 1, JSON.stringify({ remote, pushed }))
  check('客户端：拉回并解压后与本机状态逐字节一致', JSON.stringify(back.state) === JSON.stringify(bigState) && back.rev === pushed.rev)
  const stale = await pushDocument(clientA.rpc, A, { baseRev: remote.rev, state: { workouts: [] } })
  check('客户端：基线过期时如实得到冲突，不覆盖', stale.ok === false && stale.conflict === true, JSON.stringify(stale))
  let guard = null
  try { await clientA.rpc('rehearsal_other_owner') } catch (error) { guard = error?.code }
  check('客户端：本人数据接口的 owner_id 守卫仍然生效', guard === 'OWNER_MISMATCH', String(guard))
  revoked.add('tok-A')
  const expired = await pullDocument(clientA.rpc, A).then(() => null, error => error?.code)
  check('客户端：会话失效时不发请求', expired === 'SESSION_REQUIRED', String(expired))
  revoked.delete('tok-A')

  // ── 搭子代记：授权 ──────────────────────────────────────────────────────────────
  const goodPayload = (id, sessionId, exId, set) => ({ id, payload: { kind: 'set', sessionId, d: '2026-12-13', exId, set } })
  r = await callAs(pg, null, REC_PUSH, [A, JSON.stringify([goodPayload('x1', 's1', 'ex', { w: 60 })])])
  check('代记：未登录被拒绝', !r.ok && r.message === 'ACCOUNT_REQUIRED', JSON.stringify(r))
  r = await callAs(pg, B, REC_PUSH, [B, JSON.stringify([goodPayload('x1', 's1', 'ex', { w: 60 })])])
  check('代记：投给自己被拒绝', !r.ok && r.message === 'INVALID_OWNER', JSON.stringify(r))
  r = await callAs(pg, B, REC_PUSH, [A, JSON.stringify([])])
  check('代记：空批次被拒绝', !r.ok && r.message === 'INVALID_BATCH', JSON.stringify(r))
  r = await callAs(pg, B, REC_PUSH, [A, JSON.stringify(Array.from({ length: 101 }, (_, i) => goodPayload('b' + i, 's1', 'ex', {})))])
  check('代记：超过 100 条的批次被拒绝', !r.ok && r.message === 'INVALID_BATCH', JSON.stringify(r))
  r = await callAs(pg, C, REC_PUSH, [A, JSON.stringify([goodPayload('x1', 's1', 'ex', { w: 60 })])])
  check('代记：没有授权的人整批被拒绝', !r.ok && r.message === 'PARTNER_NOT_AUTHORIZED' && r.code === '42501', JSON.stringify(r))
  check('代记：被拒绝的批次没有留下记录', (await privs()).rec_rows === 0)
  await pg.query('delete from easy_private.partner_grants where subject_id = $1 and recorder_id = $2', [A, B])
  r = await callAs(pg, B, REC_PUSH, [A, JSON.stringify([goodPayload('x1', 's1', 'ex', { w: 60 })])])
  check('代记：授权撤销后整批被拒绝', !r.ok && r.message === 'PARTNER_NOT_AUTHORIZED', JSON.stringify(r))
  await pg.query('insert into easy_private.partner_grants(subject_id, recorder_id) values ($1,$2)', [A, B])
  await pg.query('update easy_private.accounts set active = false where user_id = $1', [A])
  r = await callAs(pg, B, REC_PUSH, [A, JSON.stringify([goodPayload('x1', 's1', 'ex', { w: 60 })])])
  check('代记：主人账户停用后整批被拒绝', !r.ok && r.message === 'PARTNER_NOT_AUTHORIZED', JSON.stringify(r))
  await pg.query('update easy_private.accounts set active = true where user_id = $1', [A])

  // ── 搭子代记：不合规的单条拒绝，其余照常接收 ────────────────────────────────────
  const bad = [
    { id: 'bad-kind', payload: { kind: 'cardio', sessionId: 's2', d: '2026-12-13', exId: 'ex', set: {} } },
    { id: 'bad-weight', payload: { kind: 'set', sessionId: 's2', d: '2026-12-13', exId: 'ex', set: { w: 60 }, weight: 70 } },
    { id: 'bad-nested', payload: { kind: 'set', sessionId: 's2', d: '2026-12-13', exId: 'ex', set: { w: 60, measurements: { waist: 80 } } } },
    { id: 'bad-owner', payload: { kind: 'set', sessionId: 's2', d: '2026-12-13', exId: 'ex', set: {}, user_id: A } },
    { id: 'bad-date', payload: { kind: 'set', sessionId: 's2', d: '2026/12/13', exId: 'ex', set: {} } },
    { id: 'bad-noset', payload: { kind: 'set', sessionId: 's2', d: '2026-12-13', exId: 'ex' } },
    { id: 'bad-exid', payload: { kind: 'set', sessionId: 's2', d: '2026-12-13', exId: '', set: {} } },
    { id: 'bad-session', payload: { kind: 'set', sessionId: '', d: '2026-12-13', exId: 'ex', set: {} } },
    { id: 'x'.repeat(251), payload: { kind: 'set', sessionId: 's2', d: '2026-12-13', exId: 'ex', set: {} } },
    { id: 'bad-big', payload: { kind: 'set', sessionId: 's2', d: '2026-12-13', exId: 'ex', set: { note: 'x'.repeat(70000) } } },
  ]
  const mixed = await clientB.rpc('easy_v2_partner_record_push', { p_owner: A, p_records: [...bad, goodPayload('good-1', 's2', 'ex-squat', { w: 100, r: 5 })] })
  check('代记：不合规的单条被拒绝，合规的照常接收', mixed.owner_id === A && JSON.stringify(mixed.accepted) === JSON.stringify(['good-1']) && mixed.rejected.length === bad.length && mixed.rejected.every(x => x.reason === 'INVALID_RECORD'), JSON.stringify(mixed).slice(0, 400))
  check('代记：不合规的记录没有落库', (await privs()).rec_rows === 1)

  // ── 搭子代记：走真实客户端代码（创建 → 投递 → 幂等 → 拉回 → 并入）──────────────
  const boxB = memoryStorage()
  const boxA = memoryStorage()
  const rec1 = createPartnerSet({ owner: A, by: B, sessionId: 's1', d: '2026-12-13', start: 1000, exId: 'ex-bench', set: { w: 60, r: 10, type: 'n' }, now: 1797134000000, salt: 'a1', id: 'pr-b-1' })
  const rec2 = createPartnerSet({ owner: A, by: B, sessionId: 's1', d: '2026-12-13', start: 1000, exId: 'ex-bench', set: { w: 65, r: 8 }, now: 1797134001000, salt: 'a2', id: 'pr-b-2' })
  enqueueRecord(boxB, A, rec1)
  enqueueRecord(boxB, A, rec2)
  const flushed = await flushOutbox({ storage: boxB, rpc: clientB.rpc, ownerId: A })
  check('客户端：搭子投递两条代记记录', flushed.sent === 2 && flushed.pending === 0 && flushed.rejected === 0, JSON.stringify(flushed))
  const stored = (await pg.query('select owner_id, record_id, created_by from easy_private.partner_records order by record_id')).rows
  check('服务端：记录归属于主人、记在代记人名下', stored.length === 3 && stored.filter(x => x.record_id.startsWith('pr-b-')).every(x => x.owner_id === A && x.created_by === B), JSON.stringify(stored))
  enqueueRecord(boxB, A, rec1)
  enqueueRecord(boxB, A, rec2)
  const retried = await flushOutbox({ storage: boxB, rpc: clientB.rpc, ownerId: A })
  check('服务端：重复投递不会多出记录（幂等）', retried.sent === 2 && (await privs()).rec_rows === 3, JSON.stringify(retried))

  const pulled = await pullPartnerRecords({ storage: boxA, rpc: clientA.rpc, ownerId: A })
  check('客户端：主人按游标拉回三条代记记录', pulled.records.length === 3 && pulled.serverSeq > 0, JSON.stringify(pulled).slice(0, 200))
  const S = { workouts: [] }
  const merged = mergePartnerRecords(S, pulled.records, { ownerId: A })
  const sets = S.workouts.flatMap(w => w.entries.flatMap(e => e.sets))
  check('客户端：并入主人自己的历史，每组带着记录 id 与代记人', merged.added === 3 && merged.skipped === 0 && sets.length === 3 && sets.every(s => s.pid && s.by === B && s.done === true), JSON.stringify({ merged, sets }))
  const again = await pullPartnerRecords({ storage: boxA, rpc: clientA.rpc, ownerId: A })
  const dup = mergePartnerRecords(S, again.records, { ownerId: A })
  check('客户端：同一游标再取一次结果不变，重复并入按记录 id 去重', again.records.length === 3 && dup.added === 0 && dup.skipped === 3, JSON.stringify({ again: again.records.length, dup }))
  writeCursor(boxA, A, pulled.serverSeq)
  const next = await pullPartnerRecords({ storage: boxA, rpc: clientA.rpc, ownerId: A })
  check('客户端：游标之后没有新记录', next.records.length === 0 && next.serverSeq === pulled.serverSeq, JSON.stringify(next))
  const others = await pullPartnerRecords({ storage: memoryStorage(), rpc: clientC.rpc, ownerId: C })
  const partnerOwn = await pullPartnerRecords({ storage: memoryStorage(), rpc: clientB.rpc, ownerId: B })
  check('服务端：无关的人与代记人自己都拉不到主人的记录', others.records.length === 0 && partnerOwn.records.length === 0, JSON.stringify({ others: others.records.length, partnerOwn: partnerOwn.records.length }))

  // ── 搭子代记：并发（两个连接，真实交错）──────────────────────────────────────────
  // 这两段用两个连接按固定顺序交错事务，证明的是「不会静默丢记录」与「授权没了就落不了库」，
  // 不是函数自己能跑（上面已经跑过一遍）。每段结束后都把自己造出来的记录清掉。
  const pg3 = db.getPgClient()
  await pg3.connect()
  const openAs = async (client, uid) => {
    await client.query('begin')
    await client.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [uid, claims(uid, SID[uid])])
    await client.query('set local role authenticated')
  }
  const settled = async client => { try { await client.query('rollback') } catch { /* 已经结束 */ } }
  const rowIds = async (owner, ids) => (await pg.query(
    'select record_id from easy_private.partner_records where owner_id = $1 and record_id = any($2::text[]) order by record_id', [owner, ids])).rows.map(x => x.record_id)

  // 1) 游标不能跳过还没提交的记录：两个投递先后取到相邻的 seq，后取 seq 的先提交，
  //    主人这时拉走并把游标推进到它上面；先取 seq 的那次随后提交。
  //    有账户行锁时第二次投递会等第一次提交，顺序被强制成「先取先提交」，主人不会漏。
  await pg.query('delete from easy_private.partner_records')
  await openAs(pg, B)
  await pg.query(REC_PUSH, [A, JSON.stringify([goodPayload('race-early', 's9', 'ex-bench', { w: 50, r: 10 })])])
  await openAs(pg2, B)
  await pg2.query("set local statement_timeout = '1500ms'")
  let lateBlocked = false
  try {
    await pg2.query(REC_PUSH, [A, JSON.stringify([goodPayload('race-late', 's9', 'ex-bench', { w: 55, r: 8 })])])
    await pg2.query('commit')                   // 没有锁时：后取 seq 的这次先提交
  } catch (error) { lateBlocked = true; void error }
  check('并发投递：同一主人的第二次投递要等第一次提交（seq 按提交顺序给，主人按游标拉不会漏）', lateBlocked, '第二次投递没有被拦住')
  // 主人此刻拉一次，把游标记下来：没有锁时这里拉到的是后提交的那条，游标停在它的 seq 上。
  const midPull = await callAs(pg3, A, REC_PULL, [0, 200])
  const cursorAfterMid = midPull.ok ? midPull.row.r.server_seq : -1
  await pg.query('commit')                      // 先取 seq 的那次现在才提交
  await settled(pg2)
  if (lateBlocked) {                            // 被拦住的那次重新发一遍（真机上就是等锁）
    await openAs(pg2, B)
    await pg2.query(REC_PUSH, [A, JSON.stringify([goodPayload('race-late', 's9', 'ex-bench', { w: 55, r: 8 })])])
    await pg2.query('commit')
  }
  const afterPull = await callAs(pg3, A, REC_PULL, [cursorAfterMid, 200])
  const gotAfter = afterPull.ok ? afterPull.row.r.records.map(x => x.id) : []
  check('并发投递：按上次拉到的游标再拉，两条都在（没有一条被游标跳过）',
    (await rowIds(A, ['race-early', 'race-late'])).length === 2 && gotAfter.includes('race-early'), JSON.stringify({ cursorAfterMid, gotAfter }))
  await pg.query('delete from easy_private.partner_records where owner_id = $1 and record_id = any($2::text[])', [A, ['race-early', 'race-late']])

  // 2) 解除绑定不能插进在途投递的中间：投递在授权还在时过了校验，
  //    授权被删掉之后才提交，记录就落进了主人的待收表。
  await pg.query('insert into easy_private.partner_grants(subject_id, recorder_id) values ($1,$2) on conflict do nothing', [A, B])
  await openAs(pg, B)
  await pg.query(REC_PUSH, [A, JSON.stringify([goodPayload('race-revoke', 's9', 'ex-bench', { w: 60, r: 6 })])])
  await openAs(pg2, A)
  await pg2.query("set local statement_timeout = '1500ms'")
  let unlinkBlocked = false
  try { await pg2.query(UNLINK, [B]); await pg2.query('commit') } catch (error) { unlinkBlocked = true; void error }
  // 说明：这一段在**没有**账户行锁的版本上也通过——投递插入时对 accounts 的外键键共享锁，
  // 加上解除绑定自己要对两个账户加 for update，已经把解除绑定挡在在途投递后面。
  // 所以它确认的是「保护在」，不是「本轮的锁修好了它」（锁修好的是上面那条游标漏记录）。
  check('并发解除绑定：解除绑定不能插进在途投递中间（否则记录会在授权消失后才落库）', unlinkBlocked, '解除绑定插到了在途投递前面')
  await pg.query('commit')                      // 在途投递提交（此时授权仍在）
  await settled(pg2)
  if (unlinkBlocked) {                          // 被拦住的那次解除绑定重新做一遍（真机上就是等锁）
    await openAs(pg2, A)
    await pg2.query(UNLINK, [B])
    await pg2.query('commit')
  }
  const afterUnlink = await callAs(pg, B, REC_PUSH, [A, JSON.stringify([goodPayload('race-after-revoke', 's9', 'ex-bench', { w: 60, r: 6 })])])
  check('并发解除绑定：解除之后再投递整批被拒，且主人待收表里没有解除后的记录',
    !afterUnlink.ok && afterUnlink.message === 'PARTNER_NOT_AUTHORIZED' && (await rowIds(A, ['race-after-revoke'])).length === 0, JSON.stringify(afterUnlink))
  await pg.query('delete from easy_private.partner_records where owner_id = $1 and record_id = any($2::text[])', [A, ['race-revoke', 'race-after-revoke']])
  await pg.query('insert into easy_private.partner_grants(subject_id, recorder_id) values ($1,$2) on conflict do nothing', [A, B])
  await pg3.end()

  // ── 搭子按账号邀请与解除绑定 ────────────────────────────────────────────────────
  const linkPrivs = async () => (await pg.query(LINK_PRIVS)).rows[0]
  const grantCount = async () => (await pg.query('select count(*)::int as n from easy_private.partner_grants')).rows[0].n
  let lp = await linkPrivs()
  check('按账号邀请：anon / service_role 不能执行任何一个新接口',
    !lp.anon_link_request && !lp.anon_link_list && !lp.anon_link_respond && !lp.anon_link_cancel && !lp.anon_unlink &&
    !lp.service_link_request && !lp.service_link_list && !lp.service_link_respond && !lp.service_link_cancel && !lp.service_unlink, JSON.stringify(lp))
  check('按账号邀请：authenticated 可以执行五个接口',
    lp.auth_link_request && lp.auth_link_list && lp.auth_link_respond && lp.auth_link_cancel && lp.auth_unlink, JSON.stringify(lp))
  check('按账号邀请：新表对四个角色都没有表级权限，且已开启行级安全',
    !lp.anon_link_table && !lp.auth_link_table && !lp.service_link_table && lp.link_rls === true, JSON.stringify(lp))

  r = await callAs(pg, null, LINK_REQUEST, [EMAIL[B]])
  check('按账号邀请：未登录被拒绝', !r.ok && r.message === 'ACCOUNT_REQUIRED' && r.code === '42501', JSON.stringify(r))
  r = await callAs(pg, C, LINK_REQUEST, [EMAIL[B]], { role: 'anon' })
  check('按账号邀请：anon 调用被拒绝', !r.ok && r.code === '42501', JSON.stringify(r))
  r = await callAs(pg, C, LINK_REQUEST, ['不是邮箱'])
  check('按账号邀请：不是邮箱的输入被拒绝', !r.ok && r.message === 'INVALID_EMAIL', JSON.stringify(r))
  r = await callAs(pg, C, LINK_REQUEST, ['nobody@rehearsal.invalid'])
  check('按账号邀请：账号不存在时如实拒绝，也不建请求', !r.ok && r.message === 'ACCOUNT_NOT_FOUND' && (await linkPrivs()).link_rows === 0, JSON.stringify(r))
  r = await callAs(pg, C, LINK_REQUEST, [EMAIL[C]])
  check('按账号邀请：邀请自己被拒绝', !r.ok && r.message === 'INVALID_TARGET', JSON.stringify(r))
  await pg.query("update easy_private.accounts set must_change_password = true, activation_expires_at = now() + interval '1 day' where user_id = $1", [B])
  r = await callAs(pg, C, LINK_REQUEST, [EMAIL[B]])
  check('按账号邀请：对方账户未激活时当作不存在', !r.ok && r.message === 'ACCOUNT_NOT_FOUND', JSON.stringify(r))
  await pg.query('update easy_private.accounts set must_change_password = false, activation_expires_at = null where user_id = $1', [B])

  r = await callAs(pg, C, LINK_REQUEST, [EMAIL[B].toUpperCase()])
  check('按账号邀请：邮箱大小写不敏感；返回体不含邮箱，也不含对方的显示名',
    r.ok && r.row.r.owner_id === C && r.row.r.status === 'pending' && r.row.r.reused === false
      && !('to_name' in r.row.r) && !JSON.stringify(r.row.r).includes('@') && !JSON.stringify(r.row.r).includes('玉'), JSON.stringify(r))
  const rid = r.ok ? r.row.r.request_id : null
  r = await callAs(pg, C, LINK_REQUEST, [EMAIL[B]])
  check('按账号邀请：同一对账户重复发起返回同一条请求（幂等）', r.ok && r.row.r.request_id === rid && r.row.r.reused === true && (await linkPrivs()).link_rows === 1, JSON.stringify(r))

  r = await callAs(pg, B, LINK_LIST)
  check('按账号邀请：被邀请人看到收到的请求', r.ok && r.row.r.owner_id === B && r.row.r.requests.length === 1 && r.row.r.requests[0].direction === 'incoming' && r.row.r.requests[0].other_id === C && r.row.r.requests[0].other_name === '路人', JSON.stringify(r))
  r = await callAs(pg, C, LINK_LIST)
  check('按账号邀请：邀请人看到自己发出的请求', r.ok && r.row.r.requests.length === 1 && r.row.r.requests[0].direction === 'outgoing' && r.row.r.requests[0].other_id === B, JSON.stringify(r))
  r = await callAs(pg, A, LINK_LIST)
  check('按账号邀请：无关的人看不到别人的请求', r.ok && r.row.r.requests.length === 0, JSON.stringify(r))

  r = await callAs(pg, A, LINK_REQUEST, [EMAIL[B]])
  check('按账号邀请：已经是搭子时拒绝', !r.ok && r.message === 'ALREADY_LINKED', JSON.stringify(r))

  const grantsBefore = await grantCount()
  r = await callAs(pg, C, LINK_RESPOND, [rid, true])
  check('按账号邀请：邀请人不能替对方确认', !r.ok && r.message === 'INVALID_REQUEST', JSON.stringify(r))
  check('按账号邀请：对方确认之前没有任何授权', (await grantCount()) === grantsBefore)

  r = await callAs(pg, B, LINK_RESPOND, [rid, true])
  check('按账号邀请：被邀请人确认后请求变为已接受', r.ok && r.row.r.owner_id === B && r.row.r.status === 'accepted', JSON.stringify(r))
  const grant = (await pg.query('select subject_id, recorder_id from easy_private.partner_grants where subject_id = $1 and recorder_id = $2', [C, B])).rows[0]
  check('按账号邀请：确认后写入与已部署 accept 相同的一行授权（邀请人 = 主人，确认人 = 代记人）', !!grant && grant.subject_id === C && grant.recorder_id === B, JSON.stringify(grant))
  const auditRow = (await pg.query('select action from easy_private.audit where actor_id = $1 and target_id = $2 order by id desc limit 1', [B, C])).rows[0]
  check('按账号邀请：确认留下审计记录', auditRow?.action === 'partner_accept', JSON.stringify(auditRow))
  r = await callAs(pg, B, PARTNERS)
  check('按账号邀请：已部署的搭子列表里出现对方，方向正确', r.ok && r.row.r.some(p => p.user_id === C && p.can_record_for === true && p.can_record_for_me === false), JSON.stringify(r))
  r = await callAs(pg, C, PARTNERS)
  check('按账号邀请：主人一侧看到对方可以帮自己代记', r.ok && r.row.r.some(p => p.user_id === B && p.can_record_for_me === true && p.can_record_for === false), JSON.stringify(r))
  r = await callAs(pg, B, LINK_RESPOND, [rid, true])
  check('按账号邀请：同一条请求不能确认两次', !r.ok && r.message === 'INVALID_REQUEST', JSON.stringify(r))
  r = await callAs(pg, B, LINK_LIST)
  check('按账号邀请：确认后请求不再列出', r.ok && r.row.r.requests.length === 0, JSON.stringify(r))

  // 走真实客户端代码：已部署的形状、请求封装与 owner_id 守卫。
  const partnersB = await listPartners(clientB.rpc)
  check('客户端：按已部署的形状读出搭子与两个方向', partnersB.some(p => p.id === C && p.allow === true && p.allowForMe === false) && partnersB.some(p => p.id === A && p.allow === true), JSON.stringify(partnersB))
  const asked = await requestPartnerLink(clientC.rpc, EMAIL[A])
  check('客户端：按账号发起邀请', asked.owner_id === C && asked.status === 'pending' && typeof asked.request_id === 'string', JSON.stringify(asked))
  const inbox = await listPartnerLinks(clientA.rpc)
  check('客户端：被邀请人读出收到的邀请', inbox.length === 1 && inbox[0].incoming === true && inbox[0].otherId === C && inbox[0].otherName === '路人', JSON.stringify(inbox))
  const declined = await respondPartnerLink(clientA.rpc, inbox[0].id, false)
  check('客户端：拒绝邀请', declined.status === 'declined' && (await grantCount()) === grantsBefore + 1, JSON.stringify(declined))
  const askedAgain = await requestPartnerLink(clientC.rpc, EMAIL[A])
  const cancelled = await cancelPartnerLink(clientC.rpc, askedAgain.request_id)
  let secondCancel = null
  try { await cancelPartnerLink(clientC.rpc, askedAgain.request_id) } catch (error) { secondCancel = String(error?.message ?? error) }
  check('客户端：撤回邀请；同一条不能撤回两次', cancelled.status === 'cancelled' && secondCancel === 'INVALID_REQUEST', JSON.stringify({ cancelled, secondCancel }))

  // 过期的请求：不再列出、不能确认，也不挡新的请求。
  await pg.query("insert into easy_private.partner_link_requests(subject_id, recorder_id, expires_at) values ($1, $2, now() - interval '1 day')", [C, A])
  r = await callAs(pg, A, LINK_LIST)
  check('按账号邀请：过期的请求不再列出', r.ok && r.row.r.requests.length === 0, JSON.stringify(r))
  r = await callAs(pg, A, LINK_REQUEST, [EMAIL[C]])
  check('按账号邀请：过期的请求不挡新的请求', r.ok && r.row.r.reused === false, JSON.stringify(r))
  await pg.query("update easy_private.partner_link_requests set status = 'cancelled' where subject_id = $1 and status = 'pending'", [C])

  // 每个账户最多 5 条待确认的请求。
  const EXTRA = [1, 2, 3, 4, 5].map(n => [`55555555-5555-4555-8555-55555555555${n}`, `x${n}@rehearsal.invalid`])
  for (const [id, email] of EXTRA) {
    await pg.query('insert into auth.users(id, email) values ($1, $2)', [id, email])
    await pg.query('insert into easy_private.accounts(user_id, display_name, must_change_password) values ($1, $2, false)', [id, '测试' + id.slice(-1)])
  }
  const capped = []
  for (const [, email] of EXTRA) capped.push((await callAs(pg, C, LINK_REQUEST, [email])).ok)
  r = await callAs(pg, C, LINK_REQUEST, [EMAIL[A]])
  check('按账号邀请：待确认的请求到 5 条后拒绝继续发起', capped.every(Boolean) && !r.ok && r.message === 'TOO_MANY_REQUESTS', JSON.stringify({ capped, r }))
  await pg.query("update easy_private.partner_link_requests set status = 'cancelled' where subject_id = $1 and status = 'pending'", [C])

  // 防滥用（2026-12-13 评审补）：一个人 24 小时内最多新发起 10 条邀请（撤回的也算），
  // 对方同一时间最多攒 5 条待确认。两条都用「新账户 + 自己的会话」来测，不动上面已经验证过的关系。
  const X = EXTRA[0][0], Y = '66666666-6666-4666-8666-666666666666'
  const XSID = 'a0000000-0000-4000-8000-00000000000a', YSID = 'b0000000-0000-4000-8000-00000000000b'
  await pg.query('insert into auth.users(id, email) values ($1, $2)', [Y, 'y@rehearsal.invalid'])
  await pg.query('insert into easy_private.accounts(user_id, display_name, must_change_password) values ($1, $2, false)', [Y, '测试 Y'])
  await pg.query('insert into auth.sessions(id, user_id) values ($1, $2), ($3, $4)', [XSID, X, YSID, Y])
  const cancelPending = async (col, id) => pg.query(
    `update easy_private.partner_link_requests set status = 'cancelled', responded_at = now() where ${col} = $1 and status = 'pending'`, [id])
  let created = 0
  for (let i = 0; i < 12; i++) {
    const res = await callAs(pg, X, LINK_REQUEST, [i % 2 ? EXTRA[1][1] : EXTRA[2][1]], { sessionId: XSID })
    if (!res.ok) break
    created++
    await cancelPending('subject_id', X)          // 每发一条就撤回：待确认永远是 0，只剩 24 小时这条在拦
  }
  r = await callAs(pg, X, LINK_REQUEST, [EXTRA[1][1]], { sessionId: XSID })
  check('按账号邀请：24 小时内新发起到 10 条后拒绝（撤回的也算，防批量试探账号）',
    created === 10 && !r.ok && r.message === 'TOO_MANY_REQUESTS', JSON.stringify({ created, r }))
  await pg.query("update easy_private.partner_link_requests set status = 'cancelled', responded_at = now() where subject_id = $1", [X])

  await cancelPending('recorder_id', B)
  for (const [id] of EXTRA) await pg.query('insert into easy_private.partner_link_requests(subject_id, recorder_id) values ($1, $2) on conflict do nothing', [id, B])
  r = await callAs(pg, Y, LINK_REQUEST, [EMAIL[B]], { sessionId: YSID })
  check('按账号邀请：对方已攒 5 条待确认时拒绝（不能拿邀请刷别人的账户页）', !r.ok && r.message === 'TOO_MANY_REQUESTS', JSON.stringify(r))
  await cancelPending('recorder_id', B)
  r = await callAs(pg, Y, LINK_REQUEST, [EMAIL[B]], { sessionId: YSID })
  check('按账号邀请：对方身上的待确认清掉后可以正常发出', r.ok && r.row.r.status === 'pending' && !('to_name' in r.row.r), JSON.stringify(r))
  await pg.query("update easy_private.partner_link_requests set status = 'cancelled', responded_at = now() where subject_id = $1 or recorder_id = $1", [Y])

  // 解除绑定：两个方向一次删掉。
  await pg.query('insert into easy_private.partner_invites values (sha256(convert_to($2, \'UTF8\')), $1, now() + interval \'10 minutes\')', [B, 'tok-keep'])
  r = await callAs(pg, B, UNLINK, [B])
  check('解除绑定：不能和自己解除', !r.ok && r.message === 'INVALID_PARTNER', JSON.stringify(r))
  r = await callAs(pg, C, UNLINK, [A])
  check('解除绑定：本来就不是搭子时不删任何授权、不写审计', r.ok && r.row.r.revoked === 0 && (await grantCount()) === grantsBefore + 1, JSON.stringify(r))
  const unlinked = await unlinkPartner(clientB.rpc, C)
  check('解除绑定：一次删掉两个方向的授权', unlinked.owner_id === B && unlinked.partner_id === C && unlinked.revoked === 1, JSON.stringify(unlinked))
  const left = (await pg.query('select count(*)::int as n from easy_private.partner_grants where (subject_id = $1 and recorder_id = $2) or (subject_id = $2 and recorder_id = $1)', [C, B])).rows[0].n
  check('解除绑定：两人之间不再有任何授权', left === 0, JSON.stringify({ left }))
  const revokeRow = (await pg.query('select action from easy_private.audit where actor_id = $1 and target_id = $2 order by id desc limit 1', [B, C])).rows[0]
  check('解除绑定：留下撤销的审计记录', revokeRow?.action === 'partner_revoke', JSON.stringify(revokeRow))
  r = await callAs(pg, B, PARTNERS)
  check('解除绑定：已部署的搭子列表里不再有对方', r.ok && !r.row.r.some(p => p.user_id === C), JSON.stringify(r))
  const invitesLeft = (await pg.query('select count(*)::int as n from easy_private.partner_invites where subject_id = $1', [B])).rows[0].n
  check('解除绑定：自己还没被用掉的邀请码一并清掉（不能解除后又被旧码接回来）', invitesLeft === 0, JSON.stringify({ invitesLeft }))

  // ── 幂等重跑 ────────────────────────────────────────────────────────────────────
  const beforeRerun = await privs()
  const linkRowsRerun = (await linkPrivs()).link_rows
  const docDigestRerun = await docDigest()
  await pg.query(DOC_SQL)
  await pg.query(PARTNER_SQL)
  await pg.query(LINK_SQL)
  const afterRerun = await privs()
  check('幂等：重复执行三份契约，数据与权限都不变', afterRerun.doc_rows === beforeRerun.doc_rows && afterRerun.rec_rows === beforeRerun.rec_rows && (await docDigest()) === docDigestRerun && afterRerun.auth_doc_push && afterRerun.auth_rec_push && (await linkPrivs()).link_rows === linkRowsRerun, JSON.stringify({ beforeRerun, afterRerun }))

  // ── 回滚与重新执行 ──────────────────────────────────────────────────────────────
  await pg.query(DOC_ROLLBACK)
  await pg.query(PARTNER_ROLLBACK)
  await pg.query(LINK_ROLLBACK)
  const gone = (await pg.query(`select to_regprocedure('public.easy_v2_doc_pull()') as dp, to_regprocedure('public.easy_v2_doc_push(bigint,jsonb)') as du,
    to_regprocedure('public.easy_v2_partner_record_push(uuid,jsonb)') as rp, to_regprocedure('public.easy_v2_partner_record_pull(bigint,integer)') as ru,
    to_regprocedure('public.easy_v2_partner_link_request(text)') as lq, to_regprocedure('public.easy_v2_partner_unlink(uuid)') as ul,
    to_regclass('easy_private.profile_documents') as dt, to_regclass('easy_private.partner_records') as rt,
    to_regclass('easy_private.partner_link_requests') as lt`)).rows[0]
  check('回滚：六个函数与三张表都不在了', Object.values(gone).every(v => v === null), JSON.stringify(gone))
  r = await callAs(pg, A, DOC_PULL)
  check('回滚：调用返回「函数不存在」而不是旧数据', !r.ok && r.code === '42883', JSON.stringify(r))
  const rolled = (await pg.query(OLD_PATH)).rows[0]
  check('回滚：旧客户端路径原样还在', oldSame(before, rolled), JSON.stringify(rolled))
  r = await callAs(pg, B, PARTNERS)
  check('回滚：已部署的搭子关系不受影响', r.ok && r.row.r.some(p => p.user_id === A), JSON.stringify(r))
  await pg.query(DOC_SQL)
  await pg.query(PARTNER_SQL)
  await pg.query(LINK_SQL)
  r = await callAs(pg, A, DOC_PULL)
  check('回滚后重新执行：契约恢复可用（文档表是空的，rev 0）', r.ok && r.row.r.rev === 0 && r.row.r.state === null, JSON.stringify(r))
  const reapplied = await privs()
  check('回滚后重新执行：权限与第一次一致', reapplied.auth_doc_pull && !reapplied.anon_doc_pull && !reapplied.auth_doc_table && reapplied.doc_rls === true && !reapplied.auth_rec_table && reapplied.rec_rls === true, JSON.stringify(reapplied))
} catch (error) {
  failed++
  console.log('FAIL  rehearsal could not finish :: ' + String(error?.stack ?? error?.message ?? error).split('\n').slice(0, 4).join(' | '))
} finally {
  await pg2?.end().catch(() => {})
  await pg?.end().catch(() => {})
  await db?.stop().catch(() => {})
  if (DIR) await rm(DIR, { recursive: true, force: true }).catch(() => {})
}
console.log(failed ? `REHEARSAL FAILED: ${failed}` : 'REHEARSAL PASSED')
process.exitCode = failed ? 1 : 0
