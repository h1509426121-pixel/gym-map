-- Applied additive owner-only diagnostics on 2026-12-08. No private record payloads.
CREATE OR REPLACE FUNCTION public.easy_v2_admin_health()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not easy_private.current_session() or not easy_private.is_owner(auth.uid())
    or coalesce(auth.jwt()->>'aal','')<>'aal2' then
    raise exception 'not authorized' using errcode='42501';
  end if;
  return jsonb_build_object(
    'database_bytes',pg_database_size(current_database()),
    'legacy_table_bytes',pg_total_relation_size('public.gym_items'::regclass),
    'migration_snapshot_bytes',pg_total_relation_size('easy_private.legacy_snapshot_20261208'::regclass),
    'legacy_rows',(select count(*) from public.gym_items),
    'migration_snapshot_rows',(select count(*) from easy_private.legacy_snapshot_20261208),
    'accounts',(select count(*) from easy_private.accounts),
    'active_accounts',(select count(*) from easy_private.accounts where active and not must_change_password),
    'legacy_access_still_granted',has_function_privilege('anon','public.gym_pull(bigint)','execute') or has_function_privilege('anon','public.gym_push(jsonb)','execute'),
    'checked_at',now()
  );
end
$function$;
revoke all on function public.easy_v2_admin_health() from public,anon;
grant execute on function public.easy_v2_admin_health() to authenticated;
