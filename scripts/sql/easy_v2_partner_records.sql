-- Easy Pro 健身搭子：代记记录的服务端投递（**staged，未在生产执行**）。
--
-- 关系本身复用已部署的接口（easy_v2_partners / easy_v2_partner_invite / easy_v2_partner_cancel /
-- easy_v2_partner_accept / easy_v2_partner_set），本文件不新建关系表。
-- 本文件只补「代记」这一段：搭子把**训练记录**投给账号主人，服务端校验授权，主人自己拉回并入自己的历史。
--
-- 规则（服务端强制，客户端只是提示）：
--   · 一个账户永久对应一个独立用户：没有共享账户、没有重复档案、没有旧共享房间。
--   · 代记必须先有授权：easy_private.partner_grants 里 owner = 主人、partner = 代记人、allow = true。
--     没有授权整批拒绝（PARTNER_NOT_AUTHORIZED）；授权撤销后同样的拒绝。
--   · 只收训练记录：payload.kind 必须是 'set'，且不得带归属字段与身体 / 健康字段；不合规的单条拒绝。
--   · 幂等：同一 (主人, 记录 id) 只存一条，重复提交不会多出一条。
--   · 归属在创建时就定死：记录写进主人的待收表，主人拉回后并入**主人自己的**文档。
--   · 主人按游标拉回（不改数据）：响应丢了可以按同一游标再取一次，不会丢；客户端按记录 id 去重。
--
-- 执行前必须由所有者完成：管理员评审、独立备份、演练库演练、冲突测试、回滚演练。
-- 本文件开头的校验块会在 easy_private.partner_grants 的列名与假设不符时直接报错，避免按错的结构执行。
--
-- 回滚：
--   drop function if exists public.easy_v2_partner_record_pull(bigint, integer);
--   drop function if exists public.easy_v2_partner_record_push(uuid, jsonb);
--   drop function if exists easy_private.partner_can_record(uuid);
--   drop table if exists easy_private.partner_records;
begin;

do $$
declare missing text;
begin
  select string_agg(c, ', ') into missing
    from unnest(array['owner_id', 'partner_id', 'allow']) c
   where not exists (
     select 1 from information_schema.columns
      where table_schema = 'easy_private' and table_name = 'partner_grants' and column_name = c);
  if missing is not null then
    raise exception 'easy_private.partner_grants 缺少列：%。请先核对实际表结构（列名 / 语义）再执行本文件。', missing;
  end if;
end $$;

create table if not exists easy_private.partner_records(
  owner_id uuid not null references easy_private.accounts(user_id),
  record_id text not null,
  created_by uuid not null references easy_private.accounts(user_id),
  payload jsonb not null,
  seq bigserial not null,
  created_at timestamptz not null default now(),
  primary key(owner_id, record_id)
);
alter table easy_private.partner_records enable row level security;
revoke all on easy_private.partner_records from public, anon, authenticated, service_role;
create index if not exists partner_records_seq on easy_private.partner_records(owner_id, seq);

-- 对方现在能不能给这个账户代记。
create or replace function easy_private.partner_can_record(p_owner uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from easy_private.partner_grants g
     where g.owner_id = p_owner and g.partner_id = auth.uid() and g.allow
  )
$$;
revoke all on function easy_private.partner_can_record(uuid) from public, anon, authenticated, service_role;

-- 搭子投递代记记录。没有授权整批拒绝；不合规的单条拒绝，其余照常接收。
create or replace function public.easy_v2_partner_record_push(p_owner uuid, p_records jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); r jsonb; rid text; body jsonb;
  accepted jsonb := '[]'::jsonb; rejected jsonb := '[]'::jsonb;
begin
  if u is null or not coalesce(easy_private.caller_ready(), false) then
    raise exception 'ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  if p_owner is null or p_owner = u then
    raise exception 'INVALID_OWNER' using errcode='22023';
  end if;
  if p_records is null or jsonb_typeof(p_records) <> 'array'
     or jsonb_array_length(p_records) = 0 or jsonb_array_length(p_records) > 100 then
    raise exception 'INVALID_BATCH' using errcode='22023';
  end if;
  if not easy_private.partner_can_record(p_owner) then
    raise exception 'PARTNER_NOT_AUTHORIZED' using errcode='42501';
  end if;
  for r in select value from jsonb_array_elements(p_records) loop
    rid := r->>'id';
    body := r->'payload';
    if rid is null or length(rid) not between 1 and 250
       or body is null or jsonb_typeof(body) <> 'object'
       or octet_length(body::text) > 65536
       or coalesce(body->>'kind', '') <> 'set'
       or (body ?| array['owner_id', 'user_id', 'weight', 'bodyweight', 'bodyFat', 'measurements', 'healthDays', 'xiaomiReadings']) then
      rejected := rejected || jsonb_build_array(jsonb_build_object('id', coalesce(rid, ''), 'reason', 'INVALID_RECORD'));
      continue;
    end if;
    insert into easy_private.partner_records(owner_id, record_id, created_by, payload)
      values (p_owner, rid, u, body)
      on conflict (owner_id, record_id) do nothing;
    accepted := accepted || jsonb_build_array(rid);
  end loop;
  return jsonb_build_object('owner_id', p_owner, 'accepted', accepted, 'rejected', rejected);
end $$;
revoke all on function public.easy_v2_partner_record_push(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.easy_v2_partner_record_push(uuid, jsonb) to authenticated;

-- 主人取回别人给自己代记的记录。按游标（seq）取，不改数据：响应丢了就按同一游标再取一次，
-- 不会丢；客户端按记录 id 去重，重复拉到也不会多出一条。
create or replace function public.easy_v2_partner_record_pull(p_since_seq bigint default 0, p_limit integer default 200) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); out jsonb; last_seq bigint;
begin
  if u is null or not coalesce(easy_private.caller_ready(), false) then
    raise exception 'ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  if p_since_seq is null or p_since_seq < 0 or p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'INVALID_ARGUMENTS' using errcode='22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.record_id, 'created_by', p.created_by, 'payload', p.payload, 'seq', p.seq, 'created_at', p.created_at
         ) order by p.seq), '[]'::jsonb),
         coalesce(max(p.seq), p_since_seq)
    into out, last_seq
    from (
      select record_id, created_by, payload, seq, created_at
        from easy_private.partner_records
       where owner_id = u and seq > p_since_seq
       order by seq
       limit p_limit
    ) p;
  return jsonb_build_object('owner_id', u, 'records', out, 'server_seq', last_seq);
end $$;
revoke all on function public.easy_v2_partner_record_pull(bigint, integer) from public, anon, authenticated, service_role;
grant execute on function public.easy_v2_partner_record_pull(bigint, integer) to authenticated;

commit;
