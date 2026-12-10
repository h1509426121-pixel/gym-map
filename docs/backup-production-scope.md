# Production backup scope and minimum permissions

Status: preparation only. Nothing in this document authorizes a production role change, a live export or a restore. The current writer is a PostgreSQL logical dump; it is not a complete Supabase project backup.

## 1. Minimum read-only role (review before any execution)

Create through an approved Supabase administrative path, not by this repository. The
role is read-only: no INSERT/UPDATE/DELETE, no schema creation and no role creation.
`BYPASSRLS` is required only because `pg_dump` reads RLS-protected tables with
`row_security = off`; it does not grant write access. Do not substitute the broader
`pg_read_all_data` grant.

```sql
-- Template only: do not run without owner/administrator review.
CREATE ROLE easy_pro_backup LOGIN PASSWORD '<set-outside-this-repo>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT CONNECT ON DATABASE postgres TO easy_pro_backup;
GRANT USAGE ON SCHEMA public, easy_private, auth, storage TO easy_pro_backup;

-- Application tables that actually exist (verified from the deployed DDL).
GRANT SELECT ON public.gym_items TO easy_pro_backup;
GRANT SELECT ON
  easy_private.accounts,
  easy_private.partner_grants,
  easy_private.partner_invites,
  easy_private.audit,
  easy_private.activation_jobs,
  easy_private.legacy_snapshot_20261208,
  easy_private.legacy_profile_claims,
  easy_private.account_items
TO easy_pro_backup;

-- Provider-managed metadata needed to restore ownership/session/object references.
-- Enumerate the exact tables in the dashboard before granting; keep this read-only.
GRANT SELECT ON ALL TABLES IN SCHEMA auth, storage TO easy_pro_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public, easy_private, auth, storage TO easy_pro_backup;

-- pg_dump sets row_security=off. Without BYPASSRLS it fails on every RLS table
-- (easy_private.* and provider tables), producing no usable archive.
ALTER ROLE easy_pro_backup BYPASSRLS;
```

Because the role is intentionally scoped, the writer must also be scoped. Set
`EASY_BACKUP_SCHEMAS=public,easy_private,auth,storage` in the private config. Without
that setting `pg_dump` attempts every schema and fails closed on the first unreadable
provider schema; it never publishes a partial archive. When the schema list changes,
re-review the grants and default privileges (new tables are not covered automatically).

RLS requirement: every `easy_private` table has RLS enabled and all privileges are
revoked from `anon`, `authenticated` and `service_role`. The backup role must therefore
be granted `SELECT` explicitly and `BYPASSRLS`; it must not be added to a data-access
role used by the application.

Connection requirements: direct or session pooler (port 5432), never transaction
pooler; TLS verified with a trusted CA downloaded from the project's Database settings;
password in a 0600 `PGPASSFILE`; service file outside the repository. Prefer separate
credentials for writing backups and for recovery.

## 2. Coverage matrix

| Object | Covered by the writer | Boundary / action |
| --- | --- | --- |
| Training sets and raw history | Yes, if the role can read the table | Verify counts, immutable IDs, days and tombstones in the drill |
| Historical plans / plan versions | Yes, same condition | Confirm the actual table/schema names in the TOC |
| Health records | Yes, same condition | Health data may need separate authorization |
| Account rows and ownership mapping | Yes, same condition | Auth internals may be provider-managed; do not infer ownership |
| Deletion markers / tombstones | Yes when stored in tables | Compare tombstone counts, not just live rows |
| Sync cursor / revision state | Yes when stored in tables | Compare maximum cursor and sequence values |
| Constraints, indexes, triggers | Yes (schema objects) | Restore with `--exit-on-error`; never silence errors |
| Functions / RPC | Yes (schema objects) | Verify signatures and a smoke call in isolation |
| RLS policies and grants | Policies/grants on dumped objects, subject to role visibility | Verify policy count and RLS-enabled state |
| Database roles | **No** (cluster-global) | Separate `pg_dumpall --roles-only` or provider export, encrypted and reviewed |
| Extensions | Schema references only | Provider-supported baseline is required |
| Storage buckets/objects metadata | Yes, the database rows | Object **bytes** are not in a logical dump |
| Storage object contents | **No** | Provider-native export or separate object copy |
| Supabase Auth managed schemas | Only if readable and restorable | Use the supported Supabase baseline; test version compatibility |
| Vault secrets / root keys | **No** | Separate protected key-recovery process |
| Edge Functions, secrets, cron, project settings | **No** | Inventory and protect separately |
| Device-only drafts, pending queue, local snapshots | **No** (not server data) | Browser export and local snapshot evidence |
| Point-in-time recovery history | **No** | Provider PITR is a separate paid/plan capability; do not assume it |

## 3. What must be proven in the first drill
- The archive TOC contains the actual application tables, the auth/storage objects that are expected to restore, functions, policies, constraints and sequences.
- Restored counts, immutable IDs, date ranges, tombstones, maximum cursor and sequence values match a same-snapshot baseline.
- Required RPCs are callable and the intended privileges/RLS state survived.
- Missing coverage (roles, storage bytes, Vault, project configuration) is recorded as an exclusion, not hidden.
- The restore target is disposable and isolated; no command targets production.

A successful `pg_dump`, a checksum, or a green CI run is not evidence of a complete Supabase disaster recovery.
