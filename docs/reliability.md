# Reliability and operations
## Release invariants
Static page version, manifest SHA-256, service-worker version must agree. A compatible candidate is activated only after startup acknowledgement; keep previous compatible shell and independent safe mode. Recovery only changes program cache. APK embeds a basic page on the original HTTPS origin and falls back on transport errors. Native upgrade must preserve package and signing certificate. Use public verification job to check actual deployed bytes.
## Data
Schema 1 legacy localStorage is authoritative; immutable record IDs and existing durable outbox remain. Local shadow snapshots in IndexedDB do not replace off-device backup. Restore copies missing device-only items, validates checksums when available, does not replay stale cloud operations. Deleted individual training groups have device-only 30-day undo; bulk/cross-device deletion not covered. Sync backoff, pending queue diagnostics, and health drafts are local improvements, not server conflict detection.
## Required next gates
1. Owner connect Supabase administrator capability. Inspect actual tables, RPC behavior, tombstone semantics, auth/RLS, retention and export capability. Create encrypted off-device DB backup and verify restore in staging before changing production.
2. Add per-record revisions/idempotency and atomic conditional writes on server; migration must accept old clients during transition; explicit conflict review with no automatic overwrite. Switch shared passcode only after every authorized client can sign in and token refresh works. Health records need separate authorization.
3. Reversible canonical IndexedDB refactor: transaction for record+outbox, migrate from an immutable copy, verify counts/IDs/digests, support old schema or prohibit incompatible code rollback, test interruption, quota, offline, multiple tabs and 10-year-size synthetic data. Keep localStorage untouched until cutover verification.
4. Pages settings: select GitHub Actions and confirm environment permits main; then validate the single regression/deploy workflow. Keep gh-pages as emergency fallback; do not replace its verified release until the official deployment succeeds.
5. Test physical OPPO: cold/warm start, airplane mode after update, same-signature install, Android Back, keyboard, theme, kill/restart, storage restrictions. Confirm no destructive migration.
6. Independent backup: source repository and versioned artifacts plus encrypted DB backups outside primary host. Do not store personal data, access credentials or private signing keys in the public repository.
## Incident
Do not uninstall or clear app data. Use settings diagnostic and local JSON export; if business UI fails, use safe mode backup. Recover only compatible program version; if sync fails, keep pending queue and reconcile before restoring anything. If public version mismatch, use deployment logs and exact previous source commit; republish fixed code under a new version.

## Approved stage 01 workflow
See docs/release-automation.md. Existing signing and Pages procedures are replaced only once the owner configures protected environments and exact public verification succeeds. Native source validation may still build unsigned APKs. No independent users until Auth/RLS isolation. Later schema and synchronization design follows the approved UUID, soft-delete and LWW timestamp rules; no migration in this stage.

## Stage 1A — 3.8.12 candidate
- Existing independent date contexts and frozen strength/sport snapshots retained. A midnight rollover now returns to today, leaving historical drafts in their original keys. Historical re-entry must be explicit. Today/map/tab navigation clears backfill; recording transitions refuse writes in progress. The amber warning is outside the content scroller. Nutrition changes person with today as its default.
- Restore accessibility pinch zoom outside the custom SVG map; include the action dock in EasyViewport ownership. Extend 360x740 regression and date/zoom assertions. The current product has no rest countdown feature; no timer UI is reintroduced in this candidate.
- Release verifier waits for the originating main run to finish, eliminating the independent verifier's premature failure when automatic promotion is still running. No schema or cloud data changes. Full PR regression required; local GitHub clone unavailable due sandbox DNS.
