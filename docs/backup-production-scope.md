# Production backup scope and minimum permissions

Status: preparation only. Nothing in this document authorizes a production role change, a live export or a restore. The current writer is a PostgreSQL logical dump; it is not a complete Supabase project backup.

## 1. Minimum read-only role (review before any execution)
Create through an approved Supabase administrative path, not by this repository. Adjust the schema list to the tables that actually exist; do not grant write privileges.

```sql
-- Template only: do not run without owner/administrator review.
CREATE ROLE easy_pro_backup LOGIN PASSWORD '<set-outside-this-repo>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
GRANT CONNECT ON DATABASE postgres TO easy_pro_backup;
GRANT pg_read_all_data TO easy_pro_backup;          -- tables, views, sequences
GRANT USAGE ON SCHEMA public, auth, storage TO easy_pro_backup;  -- verify actual schemas
GRANT SELECT ON ALL TABLES IN SCHEMA public, auth, storage TO easy_pro_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public, auth, storage TO easy_pro_backup;
-- RLS: pg_dump only exports rows visible to this role. If RLS is enabled on
-- exported tables, grant BYPASSRLS (or dump as a reviewed owner role), then
-- prove the row counts in the isolated drill. Do not assume pg_read_all_data
-- bypasses RLS. Re-review this grant with the administrator.
ALTER ROLE easy_pro_backup BYPASSRLS;
```

Connection requirements: direct or session pooler (port 5432), never transaction pooler; TLS verified with a trusted CA; password in a 0600 `PGPASSFILE`; service file outside the repository. Prefer separate credentials for writing backups and for recovery.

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
