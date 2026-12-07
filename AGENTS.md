# Easy Pro project instructions
This is a private-use gym journal. Preserve existing records and convenient local-first use. Do not invent data or change training goals without explicit requests.
- Source in src/, build.mjs generates dist/index.html and dist/version.json (exact SHA-256, schema 1).
- Read current main and gh-pages heads before any edit; work in a test branch; never force-push. Use expected head leases.
- Run node build.mjs and node --test tests/*.test.mjs; run tests/mobile-smoke.mjs in isolated Playwright context with fake records and blocked production cloud requests.
- Publish only tested exact dist blobs to gh-pages while Pages source remains branch-based; verify public HTML and manifest hash in Verify public Easy Pro release. Never equate Git commit with a successful public deployment.
- Native Android branch easy-pro-android builds unsigned release; sign offline using the original owner key. Never commit signing secrets. Do not recommend uninstalling a signed upgrade.
- Keep original origin and data schema 1 compatible; code rollback never rolls back data. Do not directly import sync queue or stale cloud sequence numbers.
- Do not change production Supabase until administrator connection, schema/RPC review, backup, migration rehearsal, conflict tests and rollback plan exist. Current shared access is not strong authentication. Never print credentials or personal records in diagnostics.
- Document each change, verified results, and remaining blockers. See docs/reliability.md.

## Product scope (owner decision, 2026-12-07)
Easy Pro is a focused fitness and physical-health journal, not an all-purpose health or reproductive-health app.
- No mandatory or standalone beginner tutorial, walkthrough, tour, wizard, or onboarding questionnaire. Start on the normal training screen; use clear labels, useful empty states and contextual controls instead. A minimal identity or privacy step is allowed only when necessary; all optional profile parameters can be filled later.
- Do not add menstrual/period/cycle tracking, prediction, reproductive-health dashboards, or collect such data. Retain optional sex-related parameters only where needed for a scientifically appropriate health calculation; never infer sex or goals from a name. Recovery, sleep, training load and body measurements are relevant to all users.
- Training goals, available time, equipment, experience and individual capacity determine plans, not gender. Preserve existing personal templates and history; new profiles must not inherit a person's bespoke plan by name. Make gym maps optional and never block logging on choosing a gym.
- Do not expand shared cloud access to new independent users until real authentication, ownership, server-side authorization and isolation have been verified. Keep local-only health data local until a safe migration and explicit authorization exist.
- Prefer direct action over extra screens: record, review progress, plan, recover. Do not add functionality just to increase feature count.
