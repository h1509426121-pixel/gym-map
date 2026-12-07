# Easy Pro project instructions
This is a private-use gym journal. Preserve existing records and convenient local-first use. Do not invent data or change training goals without explicit requests.
- Source in src/, build.mjs generates dist/index.html and dist/version.json (exact SHA-256, schema 1).
- Read current main and gh-pages heads before any edit; work in a test branch; never force-push. Use expected head leases.
- Run node build.mjs and node --test tests/*.test.mjs; run tests/mobile-smoke.mjs in isolated Playwright context with fake records and blocked production cloud requests.
- Publish only tested exact dist blobs to gh-pages while Pages source remains branch-based; verify public HTML and manifest hash in Verify public Easy Pro release. Never equate Git commit with a successful public deployment.
- Native Android branch easy-pro-android builds unsigned validation APKs. Stage 01 release workflow on main uses protected environment secrets and the original owner key; physical device acceptance gates publication. Never commit or expose signing secrets; never uninstall to upgrade. See docs/release-automation.md.
- Keep original origin and data schema 1 compatible; code rollback never rolls back data. Do not directly import sync queue or stale cloud sequence numbers.
- Do not change production Supabase until administrator connection, schema/RPC review, backup, migration rehearsal, conflict tests and rollback plan exist. Current shared access is not strong authentication. Never print credentials or personal records in diagnostics.
- Document each change, verified results, and remaining blockers. See docs/reliability.md.
- Recording-first product scope: no mandatory tutorials, no menstrual/cycle tracking; keep core logging direct and optional health goals separate. Known rules automatic; ambiguous inputs selectable; never infer health data by name or create factual records without confirmation. Preserve personal plans and raw history. Prefer measured tap/latency reductions over extra features. Never expose shared cloud data to new independent users before real auth isolation.
- Approved staged order: release automation first; then unified UUID/user_id/updated_at/deleted_at schema and Supabase Auth/RLS; then Dexie and LWW incremental sync; finally expanded Playwright regression. No Maestro or pgTAP. No business/schema modifications in stage 01.
