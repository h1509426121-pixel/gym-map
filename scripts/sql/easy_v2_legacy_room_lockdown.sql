-- Close the legacy anonymous shared room of Easy Pro. STAGED: requires the owner's
-- authorization, a fresh backup and a review before it is executed. It only changes
-- function privileges; it never reads, moves or deletes any row.
--
-- Production facts this file is written against (read-only, 2026-12-13):
--   public.gym_pull(p_since_seq bigint) and public.gym_push(p_ops jsonb) are still
--   executable by anon and authenticated, because PUBLIC keeps EXECUTE. The room they
--   serve still holds the claimed legacy rows of the two real profiles. The room is
--   protected only by a passcode that ships inside the public client bundle, so anyone
--   who reads the page can read and write that room.
--   The current client (3.16.6) never calls these functions: account mode uses the
--   account transport and local mode contacts no cloud. Only older clients do.
--
-- What it changes
--   anon, authenticated and PUBLIC lose EXECUTE on the two room functions. Tables, rows,
--   the account path (easy_v2_*) and service_role stay exactly as they are.
--
-- Impact
--   Older clients and old APKs that still sync through the shared room get a permission
--   error on their next sync. Their local records stay intact and can still be exported
--   or claimed by an account afterwards.
--
-- Preconditions
--   1. A fresh production backup exists and was restored once in an isolated place.
--   2. No device that is still in daily use depends on the shared room (owner confirms).
--   3. easy_v2_legacy_upgrade stays executable by authenticated (checked below).
--
-- Rehearsal: `node scripts/rehearse-legacy-room-lockdown.mjs` recreates the production
-- privileges on an isolated PostgreSQL and proves the effect, the untouched rows and the
-- rollback (10 checks, all passing on 2026-12-13). It never connects to production.
begin;

-- Pre-check: the account migration path must not depend on the anonymous room.
do $$
begin
  if not has_function_privilege('authenticated','public.easy_v2_legacy_upgrade(boolean)','EXECUTE') then
    raise exception 'PRECONDITION_FAILED: easy_v2_legacy_upgrade is not executable by authenticated';
  end if;
end $$;

revoke execute on function public.gym_pull(bigint) from public, anon, authenticated;
revoke execute on function public.gym_push(jsonb) from public, anon, authenticated;

-- Verification: the first four values must be false and the last one true.
--   select has_function_privilege('anon','public.gym_pull(bigint)','EXECUTE'),
--          has_function_privilege('authenticated','public.gym_pull(bigint)','EXECUTE'),
--          has_function_privilege('anon','public.gym_push(jsonb)','EXECUTE'),
--          has_function_privilege('authenticated','public.gym_push(jsonb)','EXECUTE'),
--          has_function_privilege('authenticated','public.easy_v2_legacy_upgrade(boolean)','EXECUTE');
--
-- Rollback: restores the previous reachability. The room content was never touched.
--   grant execute on function public.gym_pull(bigint) to public, anon, authenticated;
--   grant execute on function public.gym_push(jsonb) to public, anon, authenticated;

commit;
