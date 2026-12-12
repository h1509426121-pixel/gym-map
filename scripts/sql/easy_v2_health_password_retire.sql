-- Easy Pro: retire the password-gated health read.
--
-- Run only after public.easy_v2_health_read is deployed and verified for the
-- authorised account (scripts/sql/easy_v2_health_account_read.sql).
-- The full function definition and the single access-control row are kept in the
-- pre-change backup, so this step is restorable.
begin;

revoke all on function public.health_read(text, date, date, integer) from public, anon, authenticated, service_role;
drop function if exists public.health_read(text, date, date, integer);
drop table if exists health_private.health_access_control;

commit;
