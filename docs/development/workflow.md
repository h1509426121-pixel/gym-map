# Efficient development workflow
This is a local Git/gh helper, not an AI service or a new deploy route. Python 3, Node 22, Git, authenticated gh and the existing test tools are sufficient. The repository is public; never place private task text, personal records, tokens or keys in branch names, PRs or logs. Use a neutral task slug and neutral commit message.

## One-time setup
Use a trusted persistent local clone (e.g. Codex or another local coding agent). Authenticate gh once; never copy a PAT into chat. All agents read the same AGENTS.md. A connector-only ChatGPT session cannot execute local Git commands; follow the exact equivalent steps rather than claim the script ran.
```sh
git clone https://github.com/h1509426121-pixel/gym-map.git
cd gym-map
python3 ops/dev.py route "地图字体太小，优化上线"
python3 ops/dev.py locate "details-title" --task "地图字体"
python3 ops/dev.py start map-labels --task "地图字体"
```
The last command creates a sibling worktree on a unique dev/ branch, with pinned main and gh-pages. Open that returned directory in the coding agent. It does not reset or change the original checkout. Worktrees share Git history; separate agents must have distinct slugs and own their changed files. Local metadata is ignored by Git. Remote conflict protection comes from current main checks, exact PR SHA and the existing serial release proof, not a promise of distributed locking.

## Automatic task context
`python3 ops/dev.py context --task "营养文字优化" --find "health-summary"` returns prioritized first-read files (maximum four for a normal task), exact current line locations, optional dependency candidates, contracts and the suggested unit-test commands. Repeat --find up to four times for exact identifiers. The byte budget is the size of suggested first reads compared with all route candidates, not measured AI tokens or elapsed time. No source bodies or private record values are emitted. This is advisory: follow real dependencies, CSS cascade and ownership before editing.

## Small-scope iteration checks (before submitting)
Run only the relevant static/unit checks during editing:
```sh
python3 ops/dev.py test --task "地图图标" --plan
python3 ops/dev.py test --task "地图图标"
python3 ops/dev.py test --task "字体"
python3 ops/dev.py test --task "营养"
```
For browser feedback with the already installed Playwright/Chromium, use `python3 ops/dev.py test --task "营养" --browser --plan` to preview or remove --plan to run. This reuses the existing isolated browser test assertions with explicit group selection and a 390px primary page matrix; relevant independent cases still cover their original narrow/landscape sizes. Multi-domain requests use a union. Unclassified/global/protected work falls back to both full suites. The default browser invocation without --focus still runs every existing release check. Focused browser artifacts are separate (test-artifacts/scheme-c-focused); results list executed/skipped labels and case timings. Local task receipts retain up to 30 iteration timing records without storing the request text. The first command previews the selected commands; the others build from source when necessary and execute selected suites plus the shared source-composition test. Unknown, global or protected scopes use the existing fast full preflight instead. A focused pass is only an iteration signal; it is not a browser or release verification. Data/schema safety gates are unchanged. The final finish command and exact PR CI still apply. Run the full existing isolated browser suite for actual visual or functional behavior when needed.

## After editing
```sh
python3 ops/dev.py status
python3 ops/dev.py finish --message "Improve map label layout" --allow src/styles.css --allow src/map.js --publish
```
Only explicitly allowed source paths and deterministically generated artifacts can be staged. The helper rejects protected paths, unrelated changes, stale main, non-task branches, manually bumped version, and secret-looking files; a protected task must follow the documented manual review process. It regenerates from source (including after a preview build), advances the patch version only if web bytes change, checks, commits exact paths, pushes the task branch, and creates or finds one matching PR. Small local UI and docs-only tasks run fast local preflight (syntax, deterministic build, unit tests and release metadata), without reinstalling browser tooling. Scoped functional/global source tasks run full preflight and both isolated browser suites. Use --full-local to request full local checks for any task; every mode still requires complete exact PR CI. It delegates merging/public checks to ops/release_pr.py; no second deployment path. Without --publish it stops at PR creation. Full local mode requires a working Playwright browser installed; if needed use the existing pinned installation procedure, never weaken CI.

```sh
python3 ops/dev.py resume --publish
```
Before a commit, fix any failed local test and retry the same finish command with the same allowed paths; regenerated files and the single assigned version are tracked in the task receipt. After a commit, resume from the same pinned worktree. Test artifacts and Python caches are ignored, never staged. If an operation is ambiguous inspect refs/PR, do not start a second release. If main changed, re-review/rebase on current main in a fresh task after resolving conflicts; no force push. No background work is promised by this helper. Read CI's exact failing step; fix root cause rather than rerunning blindly. Successful PR tests remain mandatory, with exact merge-tree proof reuse already in CI.

## Task routing and scope
- local: one clear UI domain, minimal edit. Read relevant contract + actual selector/function and tests only. Do not conduct another global audit.
- scoped: one functional domain or several related UI domains; check dependency boundaries and affected tests.
- global: explicitly broad request; inspect all applicable domains, stage in independent reversible changes.
- protected: data, auth, migrations, cloud, backups, sync, native signing, secrets; no automatic production changes. Separate safety gate.
- release-only: inspect existing pinned release, not a new version.
The route is advisory, not a security boundary or an automatic natural-language code editor. Unknown terms default to scoped investigation. Final CI remains full; selective reads/tests save iteration time, not safety. The helper reports actual states, not estimated speed gains.

## Handoff and efficiency measurement
The ignored per-worktree task receipt stores base SHA, Pages SHA, scope, branch, candidate commit and PR. `status` reconstructs actual changed paths/version from Git, so no manually updated CURRENT_STATE file is required. The receipt captures measured local check duration and task start timestamp. In each PR record one concise purpose, exact validation, unresolved blockers and measured elapsed times; never include raw user data. On failure consult docs/web-release-incidents.md and add a deterministic regression where appropriate. Measure lead time from task start to public verification, local checks, CI time, tool calls and number of repeated attempts before/after this change; no fabricated benchmark.

## Follow-on modularization
First use the index to remove broad file reads. Extract pure helpers and domain renderers only with an equivalence test and one release per boundary. Start with nutrition and chart presentation, then plan/history state, then shared control/CSS ownership. Storage/Sync/Auth and independent disaster recovery are protected tasks. Avoid a giant rewrite, a framework migration, or new paid services. Existing shared components should be reused before creating new ones.
