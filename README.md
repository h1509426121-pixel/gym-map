# gym-map
健身房交互地图
交互式器械地图和训练记录网页，支持按部位搜索、查看器械详情、按动作记组、查询历史和导出 CSV。训练记录保存在使用者自己的浏览器里。

## 在本机预览

用浏览器打开 `dist/index.html`。需要以本地网页地址预览时，在项目目录运行 `python3 -m http.server 8765 --bind 127.0.0.1 --directory dist`，再打开 [本机预览](http://127.0.0.1:8765/)。

## 开发入口
AI 开发统一读取 [AGENTS.md](AGENTS.md)、[PROJECT_MAP.md](PROJECT_MAP.md) 和 [开发工作流](docs/development/workflow.md)。本地代理用 `python3 ops/dev.py route "需求"` 精准定位，独立 worktree 开发，完成后用同一脚本提交并调用已有正式发布流程。无需每次整理长提示词。

## 修改源码

页面源码位于 `src/`，器械资料和地图分别在 `equipment.json` 和 `floorplan.svg`。修改后运行 `node build.mjs` 生成可离线打开的 `dist/index.html`。

## Release checklist (required)
GitHub Pages currently serves the root of the `gh-pages` branch, NOT the `main` source branch. After tests pass and main is updated, publish the exact blobs under main/dist into the root of gh-pages (preserve .nojekyll). Verify index.html, manifest.webmanifest, sw.js and version.json blob SHAs match before reporting deployment. Do not claim the APK has updated until the public version.json and the phone confirm it. Native APK changes require a separate build and compatible signing key.

2.3 update checks run on startup/resume and every 30 seconds while visible. Automatic reload requires safe idle state; pending edits, timer, forms, map/health entry defer reload. A matching page version is verified before reload; a per-session retry limit prevents loops. Manual update remains available.

2.4 startup: after a successful first visit and service-worker installation, ordinary navigation serves the cached HTML shell immediately. The separate 30-second update logic remains network-based; explicit versioned reloads fetch and verify the requested HTML version, with cached fallback on failed/incomplete rollout. First install and missing caches still require network. Native shell 1.1.0 already specifies a small splash graphic, light background and zero artificial delay; use a compatible signed shell only after local data backup.

## Historical release notes (3.0 onward)
The following version notes describe their original changes; current AGENTS.md and docs/release-automation.md take precedence.

## 3.0 release and migration
The settings restore tool merges missing device-only health records, machine settings and drafts; existing keys and deletion markers win. It never replays the cloud outbox or restores stale cloud sequence numbers. Sync and reconcile unsent training with the original backup before removing the old app. Current sole web release route: verified main promotion to gh-pages root, branch-source Pages deployment, then public byte verification; see docs/release-automation.md. Manual rollback accepts a previous main ancestor with a compatible built release and validates its version. No database migration. Keep the release keystore off GitHub, sign locally or configure repository Actions secrets privately.

## 3.1 reliability
Data schema remains 1. Unknown schema is rejected, not overwritten. Existing sync queue and ID behavior are preserved, queue read failure is surfaced (not zero), automatic failed sync backs off. Health goal and detailed sleep drafts are tracked by owner/date, successful saves clear them. Diagnostic report excludes names, values, credentials and raw error messages. New releases have exact HTML SHA-256 and schema in version.json. Service worker keeps last acknowledged shell and previous compatible shell; early startup watchdog can request recovery; recovery changes program cache only. Independent safe overlay can display local backup when boot fails. No production DB migration or cloud authorization change was attempted. Android 3.0 native fallback still has an offline ordering issue; requires separately tested signed shell upgrade. Pages uses the existing branch-source path; confirm authorization and public bytes for each actual release. Do not store signing key in repo.

Recovery transitions are serialized. A pending candidate is promoted only by a matching successful boot; stale acknowledgements cannot overwrite a selected stable version. Explicit recovery excludes the failed version. If both compatible cached versions are unusable, the independent safe page allows a local backup and explicit repair. Recovery is code-only, schema 1.

## 3.2 local data safety
Seven bounded IndexedDB shadow snapshots, at most hourly when changed (manual force available); retained within the same device, not independent cloud backup. Portable JSON now has a deterministic SHA-256 checksum; legacy JSON remains supported. Verify before preview/apply, never overwrite existing health keys or replay pending cloud operations. Pending review export contains local reconciliation details only. Health drafts persist per person/date. Local individual set deletion/undo keeps 30-day recovery records; restoring creates a fresh set ID and queues normal sync. No changes to Supabase production authorization, schema or cloud conflict policy. Canonical records still use legacy localStorage schema 1; migration to transactional authoritative IndexedDB requires a separate, reversible data-access refactor.

## 3.2.1 recording simplification candidate
Explicit equipment/movement weighing mode is selected automatically before historical defaults; ambiguous/custom modes are folded into optional settings, and historic edits or incompatible saved drafts remain editable without converting values. No record schema or cloud change. Browser regression coverage added; release and device verification required.
- Leg02 / eq-12 uses per-side plates based on the owner's screenshot; remaining unverified machine modes are not inferred from names. Historical group classification is retained in exports but removed from the main report UI; no false work-set designation. Invalid imported draft modes fall back safely. Smoke test now covers two explicit modes and the next-version simulation.

## 3.2.2 recording efficiency candidate
Suppress redundant auto-fill hints and hide repeat when fields already match a complete previous set; reveal it again when values differ. Do not convert, duplicate, or auto-save a set. Retain equipment options instead of rebuilding unchanged DOM, read rest settings once per visible timer refresh, defer hidden history rendering and raw report export construction. Regression adds dynamic repeat checks. No data schema, account or cloud changes.

## 3.2.3 recording accuracy candidate
Optional nutrition settings estimate age from birth year (up to one year error); no name-based health seed, no rewriting saved targets. Body drafts persist per person/date with original baseline and non-overwrite backup; correct local vs cloud status. Avoid ambiguous machine guesses; remember explicitly selected weighing method per point/action. Optional sport intensity; no forced keyboard. Indexed read paths and sync backoff respected. Existing personal plans, authoritative schema and cloud unchanged. Tests and public verification required.
Indexed arrays remain in insertion order; history sorting copies them. The compact equipment label reopens the selector when the user wants to record without that point.

## 3.3.0 Scheme C candidate (not released)
Settings flow, compact top sync, semantic theme foundation, bounded map, health dates and draft cleanup, same-session rep inheritance, progress and save labels, compact health entries. Schema and cloud unchanged. See docs/scheme-c-3.3.md.

## 3.3.1 visual refinement
Responds to owner review of 3.3.0: softened controls, trailing chevrons, settings alignment/version/backup hierarchy, single-primary training action and full-width movement labels, map canvas and one-row filters, consistent week labels, history equipment deduplication, concise health summary and full-width body entry. Removed GPT weekly-copy UI and code; standard CSV and backups remain. Schema 1 unchanged. See docs/visual-polish-3.3.1.md.
