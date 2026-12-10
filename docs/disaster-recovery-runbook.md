# Easy Pro — PR6-B disaster recovery operations
Status: operational acceptance pending. This document is not evidence that a backup exists or a restore succeeded. No application version bump, production DDL/DML, or production restore is authorized by this runbook.

## 1. Trust boundary and prerequisites
- Use an owner-controlled trusted backup host with PostgreSQL client 17 or newer (not older than the server), age, GNU coreutils (sha256sum, date, etc.), bash and Python 3. Pin/review the source commit containing scripts/backup-database.sh and scripts/verify-backup.py. Run from a private checkout or verified copy. No production DB credentials or data in this public repo, public workflow logs/artifacts, AI chat or temporary shared folders.
- On the Supabase dashboard use Connect, direct or session pooler (port 5432), never transaction pooler. Configure the libpq service and password file outside the repository with mode 0600 and trusted CA certificate for verify-full. Use an existing authorized backup role with sufficient read access to the intended scope, ideally dedicated and read-only. Check exact privileges, including RLS/managed schemas, on the trusted host; a partial dump or privilege failure is not an acceptable backup. Do not create or change production roles/reset credentials under PR6-B. If no suitable credentials exist, stop for a separate owner-authorized security review.
- Store the age public recipient on the writer. Generate the recovery identity on a separate trusted offline device, preserve two offline copies and test retrieval; never give the private identity to the scheduler or store it alongside the backups. Credentials for backup writing and recovery should be separate.
- Select a dedicated mounted directory on a separate device/provider with private access, unique names, retention/versioning, and verified mount identity before running. Prefer existing off-site storage; a second folder on the same disk or same Supabase project is not independent. Cloudflare R2 Standard/B2 private object storage are candidates, not configured services. Free allowances are not spending caps. No billing activation without owner approval. Keep a separate offline copy; do not depend on a cloud account alone.
- Verify the mount and independent destination BEFORE creating the .easy-pro-backup-target marker. Do not recreate a missing marker automatically. For object storage, stage complete encrypted packages on the trusted host and copy all three files to a private versioned destination; verify after downloading from the destination. The existing writer requires a normal mounted directory and does not implement object-store upload. Do not assume that a mounted cloud sync folder is already uploaded.
- Confirm coverage of application schemas, auth, storage metadata, custom roles/grants and sequence state. Logical archives do not automatically include storage object contents, global role definitions, Vault root keys, Edge Functions/secrets, project settings, external credentials or device-only data. Securely inventory and preserve the required items separately according to provider guidance. If Storage objects are absent today, recheck on subsequent drills. Never expose configuration secrets in evidence.

## 2. First backup, scheduler and verification
Configure PGSERVICE, PGSERVICEFILE, PGPASSFILE, PGSSLROOTCERT, EASY_BACKUP_DIR and EASY_BACKUP_AGE_RECIPIENT in a private host config. Run the existing scripts; no shell tracing, no credentials in command line or logs. These commands assume environment and verified mount already configured:
```sh
bash scripts/backup-database.sh
python3 scripts/verify-backup.py --target "$EASY_BACKUP_DIR" --max-hours 24
```
The writer streams a logical dump into age encryption, validates the three-file package and publishes a unique directory. Failure stops the job; no plaintext dump is written by the writer. Ensure the role really can export all required tables and functions (managed schemas may need separate supported export); inspect archive TOC during the drill. Do not treat a valid age header, hash, fresh timestamp or a successful job as proof of a recoverable database.
- Schedule daily on a reliable trusted host (UTC fixed time), and schedule an independent freshness check at least hourly. Use scheduler failure notifications and a missed-run heartbeat from a separately available system; verify a deliberate failure against a synthetic target without changing production. An offline laptop cannot guarantee daily execution; if it sleeps, report the missed interval, do not promise 24-hour RPO. GitHub keepalive is not a database backup.
- Suggested first retention policy: 30 daily copies and 12 monthly copies, subject to measured encrypted size, storage budget and verified recovery. Use destination-level retention where available; never automatically prune the only good copy. Keep at least one prior verified copy before changing retention.
- The verifier checks the newest package, fails closed on damage/missing/stale data, and does not claim decryption or restore. Use the existing --package flag for each downloaded package; compare returned archive hash against separately stored trusted receipt. Log success/exit status and timestamp only in a private operational log. Never publish archive bytes.
- A host exit code zero is not enough for remote durability: independently retrieve a package from the off-site destination and check its checksum and freshness. Record the observed maximum interval between successful verified off-site snapshots. A missed backup is an incident, not a reason to relax the threshold.

## 3. Real isolated recovery drill
No restore commands may target the production project, production service alias, production URL or live app. Never execute dashboard restore-in-place. Use a fresh disposable isolated local PostgreSQL/Supabase stack of compatible versions; verify the actual target database/host and isolate networking from production, with no production credentials, webhook delivery or external job execution. Prefer an offline encrypted local disk for the drill. Review archive SQL/TOC and required roles/extensions before executing; restore into a disposable environment only.
1. Retrieve actual encrypted archive from independent storage. Verify all files and compare trusted receipt; begin timer at incident declaration or drill start.
2. With the offline identity in the isolated environment, run age decrypt piped to pg_restore --list using bash pipefail. Never write plaintext to an ordinary shared folder. Inspect TOC for all required application schemas, table data, indexes, constraints, policies, routines, sequence sets and auth/storage coverage. This is an archive readability check only.
3. Restore the same archive into a newly created disposable target with pg_restore --exit-on-error (no --clean against any existing environment). Raw full PostgreSQL dumps may contain provider-managed objects that cannot be restored directly into a preinitialized Supabase target. For those dependencies use the supported Supabase CLI logical backup/restore workflow and version-matched managed schema baseline. If supplementary exports or role definitions are necessary, capture, encrypt and verify them independently. Do not silence restore errors or skip required objects to obtain a green result. Review the official guide before any restore: https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore . Vault-encrypted data requires its own protected key recovery process if used.
4. Compare counts, immutable identifiers, canonical payload digests, tombstones, max sync cursor and actual sequence state, schema/RPC signatures, ownership/grants/RLS and required managed/custom objects against a source reference captured at the same consistent backup snapshot. The current writer does not capture an explicit reference snapshot; do not compare a later live count as if it were the archive's state. For the first controlled drill, ask the owner to pause client writes temporarily without altering production, privately record read-only baseline before and after dump and verify unchanged counts/digests/cursors; if they differ or any background writes occur, the reference is not proven and acceptance remains pending. A future snapshot-linked reference mechanism needs separate review if uninterrupted writes are required. Use stable ordered canonical data representation and the same timezone/versions for digests. Do not export raw rows or sensitive digests to public logs.
5. Run isolated read/write/undo/sync and authorization tests against recovered data with a separately configured test client; do not point the real app at the drill. Validate no stale queued operations replay automatically. Check device-only nutrition/drafts/venue catalogue exports and reconcile unsynced evidence separately using PR6-A's existing missing-only recovery. No production traffic during a drill.
6. Record end-to-end time from start to verified usable target; archive freshness at drill time, observed maximum successful-backup interval, all checks, unresolved gaps and test result. Retain only a non-sensitive receipt in private operator storage; securely remove the disposable plaintext environment after successful evidence capture. Keep encrypted originals. Do not record actual credentials, private identities, personal data or full dumps in the repo.

## 4. Permanent go/no-go gate
PR7 and subsequent production Auth/RLS, schema migration, storage/sync cutover or destructive recovery are blocked until an owner/operator has verified:
- off-site copy accessible independently of the production database, verified retention and restricted permissions;
- successful daily scheduler runs and independent freshness/failure alarm test (including a missed run);
- actual latest archive decrypts, restores in an isolated environment and matches a consistent source reference for required data/IDs/digests/tombstones/cursors and schema/security;
- separate coverage for custom roles, keys/configuration, storage objects where present and device-only/pending records;
- measured recovery time and successful backup interval, and documented rollback steps. Initial targets: RPO <= 24 hours, RTO <= 2 hours. These are objectives, not measured values; mark gaps explicitly.
- private dated evidence includes archive hash, source snapshot reference, restoration exit status, comparison results, measured RTO/RPO evidence, operator and remaining exclusions. Repeat a fresh backup and appropriate rehearsal before high-risk change; do not use a stale receipt.
If any item is not verified, keep production untouched. No synthetic test, source commit, checksum alone or public application release counts as a real disaster recovery pass.

References: https://supabase.com/docs/guides/platform/backups ; https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore ; https://developers.cloudflare.com/r2/pricing/ ; https://www.backblaze.com/cloud-storage/pricing .

## 5. Drill harness, retention and alerting (PR6-C)
This section describes reviewed tooling and synthetic evidence. It is still not proof that an off-site production backup or a production restore exists.

### 5.1 What exists now
- `scripts/restore-drill.py --self-test` creates a disposable local PostgreSQL cluster, seeds synthetic profile/training/health/cursor data with constraints, RLS policy, grants, an RPC and a sequence, encrypts a logical dump with a throwaway age identity, restores it into a fresh database and compares counts, immutable ID digests, dates, tombstones, cursor, constraints, RPC output, privileges and sequence state. It then runs negative cases: duplicate restore, corrupted ciphertext, unsupported manifest, truncated ciphertext, repeat drill and a killed mid-restore (single transaction must leave no partial schema). It never contacts a configured database.
- `scripts/restore-drill.py --package <pkg> --identity <offline-key> --initdb --confirm-isolated [--baseline <json>] [--require-table <schema.table>] [--evidence <file>]` drills a real package in a fresh disposable cluster. It refuses non-local hosts, Supabase hosts and any run without `--confirm-isolated`. Without `--baseline` it reports observed checks and records `reference=absent`; that is not a data-equivalence pass. `--baseline` must come from the same consistent snapshot (section 3.4), never from a later live database.
- `scripts/prune-backups.py --target <dir> [--apply]` is dry-run by default and keeps the newest copy for each of the 30 most recent dates plus the newest copy per month for 12 months and at least two verified packages. It aborts without deleting anything when the newest candidate is damaged, when no verified package exists, or when the selection would remove the last good copy. Damaged old packages are retained as evidence. Incomplete staging directories are only removed with `--remove-incomplete-hours`.
- `scripts/backup-sentinel.py --target <dir> --max-hours 24 --log <private-log>` runs the existing verifier and emits a bounded alert for missing, stale, incomplete, corrupt or unavailable storage. The optional webhook comes only from `EASY_BACKUP_ALERT_WEBHOOK`; the payload contains status, reason, time and age only, never paths, bytes, credentials or database content. Exit code 2 means alert delivery failed and is itself an incident.
- Any scheduler may run: daily writer, then sentinel, then prune. Suggested daily sequence (environment already configured, no secrets on the command line):
```sh
bash scripts/backup-database.sh
python3 scripts/backup-sentinel.py --target "$EASY_BACKUP_DIR" --max-hours 24 --log "$EASY_BACKUP_LOG"
python3 scripts/prune-backups.py --target "$EASY_BACKUP_DIR" --apply
python3 scripts/restore-drill.py --package "$LATEST_PACKAGE" --identity /secure/offline-identity \
  --initdb --confirm-isolated --require-table <schema.table> --evidence "$EASY_BACKUP_LOG.drill.json"
```
Keep the private identity off the scheduler host for normal backups; the last command is an operator drill, not an unattended job. A cron/launchd missed-run heartbeat is still required; an offline laptop cannot promise 24-hour RPO.

### 5.2 Synthetic drill evidence (2026-12-10, local disposable PostgreSQL 17.12 + age 1.4.0)
- `python3 scripts/restore-drill.py --self-test` passed in 1.9 s: dump/encrypt 0.08 s, restore 0.11 s. Restored data matched the source baseline exactly for 3 profiles, 60 training sets (2 tombstones, day range 2026-11-01..2026-12-10), 9 health records (1 tombstone), 2 equipment rows, 2 cursor rows, sequence 1060, 1 RPC, 1 policy and expected grants. Duplicate restore, corrupt ciphertext, truncated ciphertext, unsupported manifest, repeat drill and killed mid-restore all failed closed or reproduced identical data; the killed restore left no partial schema.
- This evidence covers the harness and the synthetic schema only. It does not prove the real project's tables, managed auth/storage schemas, roles, extensions, Vault keys, off-site storage, real archive size or RTO/RPO.

### 5.3 Still required by the owner/operator
- Connect the owner's Quark account to the prepared staging folder (section 6.4), retrieve one package from Quark, verify its checksum and run the isolated drill with the offline identity. A local staging file alone is not off-site success.
- Configure a read-only database role and the age recipient; keep the private identity in the owner's password manager and a second offline copy.
- Run the first real daily backup, retrieve it from Quark, verify its checksum against a separately stored receipt, and run the package drill with `--require-table` for the actual application tables and a same-snapshot baseline.
- Test a deliberate writer failure end to end: confirm the next scheduled tick retries, that one or two transient failures stay quiet, that the third consecutive failure alerts, and that webhook delivery works. Record the observed maximum backup interval.
- Until those steps are evidenced, off-site disaster recovery and production restore remain unverified; do not start PR7 or any production restore.

## 6. Scheduled local automation (launchd)

### 6.1 Orchestrator
`scripts/backup-cycle.py` runs one cycle and reuses the existing writer, verifier, sentinel and pruner:
preflight (tools, target, marker, writable, free space, recipient, password-file permissions) → non-blocking `flock` mutex → freshness skip → read-only database check → writer → newest-package verification → independent destination read-back digest → freshness check → optional retention → redacted JSONL run log → alert on failure.
It never retries inside one run and never deletes before a successful verification. Exit codes: 0 success or skipped, 1 backup/verify/retention failure, 2 alert delivery or log failure, 3 another cycle is running, 4 configuration/preflight refusal.
With `--skip-if-fresh-hours 20` a run exits 0 without touching the database when the newest verified package is newer than 20 hours; a stale or damaged newest package is not fresh, so a new backup is written. This lets every scheduled tick be a safe retry after sleep, power loss or a network outage without producing duplicate packages.
Failure notifications are quiet by design: preflight refusals that need owner action are reported immediately, mutex conflicts are suppressed, and writer/verification failures alert after 3 consecutive failures, then at most once per day at a 4-hour cadence.

Production mode requires `--allow-production` and a private config file (mode 0600) containing only these keys:
`PGSERVICE`, `PGSERVICEFILE`, `PGPASSFILE`, `PGSSLROOTCERT`, `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`, `EASY_BACKUP_DIR`, `EASY_BACKUP_AGE_RECIPIENT`, `EASY_BACKUP_ALERT_WEBHOOK`, `EASY_BACKUP_RUN_LOG`, `EASY_BACKUP_MIN_FREE_MB`, `EASY_BACKUP_MAX_HOURS`, `EASY_BACKUP_CLOUD_STAGING`, `EASY_BACKUP_ALLOW_STAGING_PRUNE`, `EASY_BACKUP_SCHEMAS`.
It refuses a target inside the repository, a target on the same device as the checkout, a missing destination marker, a world-readable config/password file, a missing age recipient, and a failed read-only database check. Independence is still an operator assertion; the same-device check only catches the most common mistake.

### 6.2 launchd
Template: `ops/launchd/com.easypro.backup.plist.example` (`StartInterval` every 4 hours, `RunAtLoad` false, `--skip-if-fresh-hours 20`, background priority, no secrets). Install only after production authorization:
```sh
plutil -lint ops/launchd/com.easypro.backup.plist.example
cp ops/launchd/com.easypro.backup.plist.example ~/Library/LaunchAgents/com.easypro.backup.plist
# Replace __REPO__, __CONFIG__ and __LOG_DIR__, then:
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.easypro.backup.plist
launchctl kickstart -k gui/$(id -u)/com.easypro.backup
launchctl print gui/$(id -u)/com.easypro.backup
# Remove: launchctl bootout gui/$(id -u)/com.easypro.backup
```
Each tick first checks the newest verified package: if it is less than 20 hours old the run exits 0 without contacting the database. Otherwise it writes a new package; a failed attempt is retried at the next tick after wake and network recovery. launchd does not run while the Mac is powered off, so a missed interval starts after wake. Record the observed maximum gap; do not promise a 24-hour RPO from this Mac alone. The mutex prevents overlapping runs; a second invocation exits 3 without writing or deleting anything and without alerting.

### 6.3 Synthetic schedule validation (2026-12-10)
A temporary launchd job (`com.easypro.backup.drill.test`, removed after the test) ran `scripts/backup-cycle.py --mode synthetic` under launchd with only PATH configured. It passed: local PostgreSQL 17.12 cluster, synthetic schema, age encryption, writer publication, checksum read-back, freshness check and redacted receipt in 1.3 s. The same cycle also passed under `env -i` (no inherited locale), after pinning `LC_ALL=C` for PostgreSQL startup. This proves launchd can execute the chain; it is not a production backup.

### 6.4 Quark folder-backup staging (owner-selected destination)
The owner's existing Quark account is the intended off-device destination. Quark's official documentation states that macOS supports **folder backup** only; it is the selected transport because it needs no CLI, Node.js, PATH change, extra sign-in or maintenance. An official Skill/CLI does exist, but using it would require a separate browser OAuth authorization, a Node.js runtime and periodic updates; it is therefore **not installed and not used** for this backup. Do not use unofficial login/token tools, browser-cookie scraping or third-party Quark backends. Rclone/AList are not used.

If the official CLI ever becomes necessary, first perform a read-only security review covering the installer, download origin, pinned version, integrity verification, dependencies, authorization scope and credential storage. Do not execute a remote install script, modify the global PATH, auto-install Node.js or touch Quark credentials before that review and explicit owner approval.

Prepared local staging: `/Users/mac/EasyProBackup/easy-pro` (mode 0700) with `.easy-pro-backup-target` and `.easy-pro-cloud-staging`. The encrypted packages are written there by the existing writer; the official Quark client performs the upload. Setup (owner, one time, GUI):
1. Quark Mac client → 电脑备份 → 文件夹备份 → choose `/Users/mac/EasyProBackup` (the parent; do not choose a random personal folder).
2. Choose “有更新时立即备份” or a daily timed backup; keep the Mac's normal sleep behavior.
3. In the Quark client, confirm the device backup shows the expected file count and capacity.

Verification is mandatory and cannot be automated through an official API:
1. Confirm the newest `easy-pro-*` package is visible in Quark (client or web).
2. Download that package from Quark to a temporary local folder (not the staging folder).
3. Run `python3 scripts/verify-backup.py --package <downloaded-package>`; the hashes must match.
4. Run `python3 scripts/restore-drill.py --package <downloaded-package> --identity <offline-key> --initdb --confirm-isolated ...` with the offline identity.
5. Only then record the receipt as off-site verified. Before this, `backup-cycle.py` reports `remote_verification=required` and `offsite=not_verified` for staging runs; a local package is not an independent backup.

Retention (verified 2026-12-10): a non-sensitive test file was backed up, retrieved with a matching SHA-256, deleted locally, and remained visible in the Quark cloud backup folder. Local deletion therefore does **not** propagate to the cloud. `backup-cycle.py` may prune local packages to 30 daily / 12 monthly with `EASY_BACKUP_ALLOW_STAGING_PRUNE=1`, and the launchd template includes `--apply-retention`. Older cloud copies remain and must be monitored against the owner's existing Quark capacity; automation never deletes cloud files.

Capacity: encrypted packages are small, but both local and cloud copies accumulate because local pruning does not remove cloud copies. Check the Quark capacity indicator periodically; if it is insufficient, review cloud-side cleanup manually before considering any paid plan. Do not purchase storage automatically. An external disk kept offline is not a continuously online target; it can only be a supplemental copy.

### 6.5 Key ceremony (owner, offline)
Generate the identity on a trusted offline device, never on the scheduler host, never in the repository, chat or logs:
```sh
umask 077
age-keygen -o easy-pro-backup-identity.txt     # private identity
age-keygen -y easy-pro-backup-identity.txt     # public recipient only goes to the writer
```
Store the private identity in the owner's existing password manager (secured by its own account recovery/2FA), plus one offline copy that is not kept next to the Quark backup. Verify the password manager is accessible from a new device before relying on it. Loss of every identity copy makes all encrypted backups unrecoverable; there is no recovery service. The writer, verifier and scheduler never need the private key.

### 6.6 Production preparation
See [backup-production-scope.md](backup-production-scope.md) for the read-only role template, explicit table list, RLS requirement, coverage matrix and exclusions (roles, storage bytes, Vault, project configuration). With the scoped role, set `EASY_BACKUP_SCHEMAS=public,easy_private,auth,storage`; appendices are recorded as exclusions, never hidden. The first real backup and restore remain blocked on the owner actions in section 5.3 and the Quark retrieval verification in section 6.4.
