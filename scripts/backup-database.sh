#!/usr/bin/env bash
# Easy Pro: encrypted, off-site PostgreSQL logical backup.
# Run from a trusted host with PostgreSQL client 17+ and age installed.
# Configure libpq PGSERVICE/PGPASSFILE (0600) outside the repo.
# Set EASY_BACKUP_DIR to a dedicated, mounted independent storage directory,
# EASY_BACKUP_AGE_RECIPIENT to the recovery operator's age PUBLIC recipient,
# and create .easy-pro-backup-target in that directory after verifying it.
# Keep the age PRIVATE identity offline, separate from the backup writer.
# Schedule this script daily via the trusted host's scheduler. Do not commit
# dumps, credentials, or identities, or put this directory in the web root.
# This is a database logical backup, NOT a complete Supabase project backup:
# Storage objects, project settings, external secrets and role definitions
# need separately secured backups. Never restore directly to production.
#
# EASY_BACKUP_SCHEMAS optionally limits the dump to a comma-separated schema list
# (for example public,easy_private,auth,storage). Use it only with a least-privilege
# read-only role; an unreadable schema makes pg_dump fail instead of silently
# producing a partial archive. Unset means the historical full-database dump.
set -euo pipefail
umask 077
: "${PGSERVICE:?Configure a read-only backup connection service}"
: "${EASY_BACKUP_DIR:?Set an independently mounted backup directory}"
: "${EASY_BACKUP_AGE_RECIPIENT:?Set the age public recipient}"
schema_flags=""
if [[ -n "${EASY_BACKUP_SCHEMAS:-}" ]]; then
  IFS=',' read -r -a schemas <<< "$EASY_BACKUP_SCHEMAS"
  for schema in "${schemas[@]}"; do
    schema="${schema#"${schema%%[![:space:]]*}"}"
    schema="${schema%"${schema##*[![:space:]]}"}"
    [[ "$schema" =~ ^[a-z_][a-z0-9_]*$ ]] || {
      echo "Invalid schema name in EASY_BACKUP_SCHEMAS" >&2; exit 1;
    }
    schema_flags="$schema_flags --schema=$schema"
  done
  [[ -n "$schema_flags" ]]
fi
[[ "$EASY_BACKUP_DIR" = /* && -d "$EASY_BACKUP_DIR" && -f "$EASY_BACKUP_DIR/.easy-pro-backup-target" ]] || {
  echo "Backup target missing or not explicitly initialized" >&2; exit 1;
}
for cmd in pg_dump age sha256sum mktemp date mv psql python3; do
  command -v "$cmd" >/dev/null || { echo "Missing $cmd" >&2; exit 1; }
done
# Connect with TLS verification, use the session/direct endpoint (not transaction pooler).
export PGSSLMODE=verify-full
export PGCONNECT_TIMEOUT=15
server_version="$(psql -XAt -v ON_ERROR_STOP=1 -c 'show server_version_num')"
[[ "$server_version" =~ ^[0-9]+$ ]] || exit 1
dump_version="$(pg_dump --version | sed -E 's/.* ([0-9]+)(\..*)?$/\1/')"
[[ "$dump_version" =~ ^[0-9]+$ ]] && (( dump_version >= server_version / 10000 )) || {
  echo "pg_dump client is older than the database" >&2; exit 1;
}
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
work="$(mktemp -d "$EASY_BACKUP_DIR/.easy-pro-incomplete.XXXXXXXX")"
trap 'rm -rf -- "$work"' EXIT
# pg_dump uses a consistent transaction snapshot. Encrypt in the pipeline:
# no unencrypted dump is written to disk. pipefail rejects partial dumps.
# shellcheck disable=SC2086 # validated schema names only
pg_dump --format=custom --compress=6 --lock-wait-timeout=10s $schema_flags |
  age --encrypt --recipient "$EASY_BACKUP_AGE_RECIPIENT" > "$work/database.dump.age"
[[ -s "$work/database.dump.age" ]]
(
  cd "$work"
  printf 'format=easy-pro-postgres-logical-v1\ncreated_utc=%s\npostgres_server_version=%s\nrestore_test=not_run\n' "$stamp" "$server_version" > manifest.txt
  sha256sum database.dump.age manifest.txt > SHA256SUMS
  sha256sum -c SHA256SUMS
)
# Independently validate the encrypted package before publication. No restore claim.
python3 "$(dirname -- "$0")/verify-backup.py" --package "$work" >/dev/null
# Publish only complete encrypted packages; unique target names avoid overwrite.
final="$EASY_BACKUP_DIR/easy-pro-$stamp-${work##*.}"
[[ ! -e "$final" ]]
mv -- "$work" "$final"
trap - EXIT
python3 "$(dirname -- "$0")/verify-backup.py" --target "$EASY_BACKUP_DIR"
printf 'Encrypted backup written: %s\n' "$final"
# Recovery drill (isolated disposable PostgreSQL/Supabase environment):
# 1. sha256sum -c SHA256SUMS
# 2. age -d -i /secure/offline-identity database.dump.age | pg_restore --list
# 3. Follow the Supabase logical restore guide for managed schemas/roles,
#    then verify auth, account isolation, row counts, sequence and sync cursors.
#    A successful archive listing is NOT a successful database restore.
# 4. Record drill date/result separately; only then mark recovery verified.
# See https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
# Retention must be configured on the independent destination, with versioning
# or immutable retention and a separate offline copy. This script never prunes.
