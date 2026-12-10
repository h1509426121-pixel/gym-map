# Scheme C 3.3 product

Historical design/product decision ledger. Current source, AGENTS.md and dedicated current contracts take precedence over superseded candidate descriptions. For target locations use PROJECT_MAP.md.

Keep schema 1, IDs, raw history, backups, outbox and map. Save only with explicit intent. Drafts by person/day/movement/equipment. New strength reps 12; inherit valid same-session reps. Comparable history weight only. Local health distinct from training/body sync. Related point counts not live availability. No independent users before Auth/RLS; no DB, Dexie or health cloud changes in this UI candidate.

Second batch: map displays selected person's comparable actual history; active in-memory session keeps its date across midnight with explicit return-to-today; health custom capacity is a preference, not a record; historical group operations remain accessible behind row menus.

3.3.2 candidate: private trusted same-device profiles only. Daily browsing uses a bottom five-tab bar and top identity. Explicit recording replaces tabs with the save console; Finish keeps saved records/drafts and suppresses automatic reopening. Active same-machine rotation preserves exercise and equipment. Historical dates require explicit backfill/edit. No account, database, or canonical storage migration.

3.3.3: no automatic rest timer, RIR entry, mandatory workout finish or manual strength-duration entry. Exit recording is navigation only. Nutrition references are optional, without automatic adequacy advice. Legacy records and exports remain compatible. Do not introduce gamification, readiness/recovery scores, forced journaling, or duplicate input.

## Owner decision — shared editing and future health sync (2026-12-08)
- Easy Pro is a trusted shared-device tool, not an independent-account product. Keep direct switching and editing of all training profiles on an already connected device; do not introduce per-person login or role isolation. Retain profile IDs for accurate attribution and statistics, and retain existing device access protections. Do not widen public database write access.
- Required future milestone: cloud synchronization for all health records, including meals/nutrition, water, sleep, and personal goals, alongside training and body measurements. Offline recording, automatic retry, and full device replacement recovery are required. Preserve all existing local health records and original IDs; avoid overwriting conflicts or duplicating data.
- Deferred explicitly by owner: do not implement health cloud sync in the current UI batch. Until an authorized backend review, backup, compatibility and migration checks are complete, keep health local and describe that limitation accurately. No database or access-control change in this documentation update.

## 3.5.0 recording-first update
Keep three tabs, shared-device editing, original record IDs and schema 1. New exercises default to 12 reps; same-day same-equipment comparable sets inherit the last valid repetitions. Historical weights only from comparable records. No mandatory rest timer or completion. Health cloud sync deferred per owner; all health data remains local until backend review. Preserve existing plan overrides and legacy template selection until explicit migration is possible. Do not guess machine weight parameters. 3.5.0 removes repeated public personal-analysis prose, not old Git history.

## Owner release requirements (2026-12-08)
- The owner prefers direct upload and release of completed changes without repeated manual confirmation. Keep essential integrity checks, avoid unnecessary waiting or repetitive full rebuilds, and do not bypass repository or hosting security controls.
- A successful upload is not a successful release. Confirm the GitHub Pages deployment result and, when accessible, verify the public version manifest, HTML and service worker against the intended release. Report each distinct state honestly, including any unverified device update.
- For stalled or startup-failed deployments, inspect workflow jobs and errors, attempt a supported retry; if unavailable, and the same release is safe and still current, re-trigger the unchanged release tree with a fast-forward commit. Re-read branch heads and avoid duplicate or stale releases. Do not claim control of GitHub queues or promise a completion time.
- Prioritize resolution of the previous release before stacking further feature changes. Preserve existing records, compatibility and device access, and keep one consistent version across generated artifacts. Never require reinstall or clearing storage as a routine update step.
- Incident reference: 3.5.0 original deployment 47900648959 stalled without jobs; verification/regression runs had startup_failure and retries returned 403. Unchanged release tree retrigger 47901888295 completed successfully. This is a recovery procedure, not a guarantee against provider outages.

## 3.8.0
Three primary tabs: data, training, nutrition. PWA back uses a single history guard; retain record drafts and map origin. Plan completion reflects valid registered sets against current target, including alternatives; no forced extras. Shared defaults with rare goal-specific substitutions; explicit day overrides remain. Archived/legacy cleanup requires explicit selection/confirmation by ID; active people are protected. Haptics optional, only after successful local write. Health cloud sync remains deferred. No schema changes.

## 3.8.1 UI contract
Use EasyInteraction.choices for all single-select form fields; the actual select remains the source of truth, with dynamic options and accessible custom dialog. No native popup styling as the default. Keep ordinary pan-y and map-specific zoom; retain system accessibility font scaling. Every selected tab has a visible static fallback. Ensure scroll-end visibility, no clipped labels, and cancel multi-pointer gestures. Verify mobile navigation and input behavior; don't equate Pages delivery with passing regression.
All business confirm/prompt paths use asynchronous EasyInteraction.confirm/prompt; verify record context after modal interactions. Native keyboard and date controls remain supported. Accessibility, Android real-device behavior and full visual regression require runtime verification; source syntax alone is not acceptance.

## 3.8.2 Training layout contract
Empty daily summaries are omitted rather than duplicating plan progress. The start action belongs to a dedicated grid row outside the scroll region, mutually exclusive with the recording dock. No clipping or isolated paint layers on the summary. Preserve backfill dates, actual recorded counts, and existing record semantics. Verify the two dock states, short viewports, and Android WebView before declaring the visual issue resolved.

## 3.8.3 Shared layout ownership
Shell and journal use flex flow: optional banners and footers never steal implicit grid tracks. Scrollable content takes remaining space. No negative margins between interactive rows, no animated details clipping, no fixed-height text boxes for meaningful status text. Short viewports may scroll rather than hide actions. Start dock is unavailable in other-sport editing; opening and closing that form refreshes navigation. Selected tabs use contrasting surface. Preserve data and normal text scaling. Static inspection and online deployment are not Android visual acceptance.

## 3.8.4 Owner interaction rules
Three primary tabs, always Nutrition / Training / Data from left to right; derive swipe order from actual navigation DOM. Re-selecting a current primary tab must not reset the selected data subpage. New strength records default to 12 reps; valid same-day comparable repetitions persist, never borrow another person's or equipment's values. Daily and weekly completion use the same canonical allocation function; no set counted twice. Completion never blocks extra recording. Past and present dates can explicitly add activity; future dates cannot record. Home title shares row with add action, no record-span pseudo-duration. Use tabular numerals and aligned counts, confirm on right and cancel on left. Keep existing custom plans, records, schema and access controls. No forced completion, new setup or extra settings. Device/browser regression and full CSS consolidation remain separate acceptance work.

## 3.8.5 — state and plan foundations (candidate)
Daily and weekly status use the same raw/valid projection and indexed day queries. Plan assignment prefers direct matches and maximizes matched known-target slots without counting a set twice, then gives remaining valid records to unknown-target actions. Raw incomplete records remain visible without falsely satisfying targets. Explicit map/journal view and journal business state drive navigation/header/recording/back decisions; do not infer recording from hidden DOM elements. Preserve existing profile plans, schema 1, outbox, device access and health-local scope. Plan historical versioning, full session persistence, modular decomposition and device visual acceptance remain separate gated work.

## 3.8.6 — release integrity and semantic colors
Centralize effective theme tokens, keep brand blue decorative and use higher-contrast semantic action colors. Explicit and system dark share the same token values. Retain every release gate; mobile and visual browser checks report independently, aggregate visual failures across viewport/theme groups and archive evidence on main too. No training, storage, account or database change. Real-device acceptance and official Pages delivery remain unverified until successful.

## 3.8.6 — component-aware release regression follow-up
Use one browser test driver for visible select dialogs, foldouts, person switching and confirmation. Historical calendar tests open the foldout and choose actual options. Avoid forced hidden controls; verify the underlying selected value after real interaction. Run mobile and visual/data suites concurrently on separate loopback origins with synthetic records, retain both reports and require both to pass before publishing. Cache pinned browser/npm downloads and install Chromium headless shell only. No change to the 3.8.6 web artifact, records or data schema. Deployment and real-device acceptance still require verification.

## 3.8.6 — canonical Web publication contract
Retire the main deploy-pages job after two zero-step deployment failures. Main CI validates and produces release evidence only. The sole web publication route is authenticated promotion to gh-pages root, then native branch Pages deployment and six-file public verification. Preserve 3.8.6 bytes. Refuse stale sources, unsuccessful regression, unverified predecessor, version reuse and divergent branch writes. Superseded verification must not be reported as online success. Use existing authorized connector or ops/pages_release.py; no GITHUB_TOKEN push, force push or new credentials. Keep native release unchanged. See docs/web-release-incidents.md.

## 3.8.7 — viewport and scroll ownership
One fixed viewport shell, one scoped content scroll owner per pane; no raw scrollIntoView in product sources. Use EasyViewport.reveal/focus, open foldouts before reveal, keep metric taps keyboard-free. VisualViewport height is applied once at shell, never again as journal padding; short viewport keeps content scroller rather than scrolling shell. Keyboard detection hides normal navigation temporarily, preserves recording controls and drafts, and restores layout on close. Dialog choices, settings, map and focus paths share the same controller. Automated real-click tests cover four phone widths, short viewport, repeated metric taps, foldout, choice dialog, input, simulated viewport resize and restoration. Real device IME acceptance remains distinct from browser emulation. No records, sync schema or personal plan changes.

## 3.8.8 — integrity and draft hardening
Dated plan versions begin with observed pre-edit reference for elapsed current-week dates; earlier unknown history remains labelled current reference, never invented. Current plan edits effective today; dated plan display and training use same resolver. Preserve legacy record fields in edits. Validate plan-eligible groups. Meal totals distinguish unknown from explicit zero, preserve manual remainders and explicitly entered incomplete daily totals, reject contradictions. Protect meal drafts before replacement, remember quantity per unit, no implicit unit conversion. Water undo bound to person/day/revision and meal undo to nutrition fields, not unrelated values. Guard asynchronous scroll restoration and use shared reveal. No backend/schema migration; independent dated plan version records use the existing plan item payload, avoiding an unbounded profile record, local health remains local. Physical device, multi-device concurrency and broader CSS consolidation remain separate acceptance work.

3.8.8 follow-up: undo context is scoped by actor/date and isolated by data domain. Asynchronous confirmation uses frozen actor/date/draft or record snapshot; prevents cross-person/date changes. Browser regression exercises actual unknown/zero nutrition, per-unit quantity restoration, independent meal/water undo, and cancelled draft reset. No automatic cloud-health or database migration.

The plan sync serializer preserves revision kind and its exact per-date ID; readers also recognize a revision with an older type label by its validated ID and payload. The current-plan reset never removes dated revisions. Static regression forbids reintroduction of raw ancestor scroll and obsolete keyboard padding.

## 3.8.19 — Home & training execution scope
- Default entry is Today's Training (`log`). Completed movements stay quiet and sort to the bottom without interrupting active recording.
- Today's Training and Weekly Plan share the same dated plan resolver and status calculator, with strict functional separation (no direct set recording, start CTA, or live execution counts in Weekly Plan; low-frequency rule/note/apply-other-day actions live in secondary disclosures or editor).
- Keep all existing personal plans (`he`, `yu`, `balanced`), custom overrides, historical records, weight modes, equipment map, and schema-1 data structures intact.

## 3.8.20 — Low-friction input & progressive disclosure invariants
- Known information auto-prefills; remembered user preferences (cup capacity, trend metric, machine settings) persist per profile without re-prompting; auto-prefill never creates factual records before confirmation.
- Keep all safety-critical confirmations (backup/restore, data conflict, delete confirmation, equipment/mode incompatibility warnings, nutrition manual-vs-meal warnings) intact while keeping routine feedback brief and quiet.

## 独立账户最终规则（2026-12-10 确认，覆盖此前任何共享账号方案）

本节为当前权威。旧的"共享房间口令"方案已废止，后续开发不得重新引入共享账号、
共享口令或默认跨账户可见性。

- 账户：仅「何」「玉」两个独立账户，手机号＋密码，仅邀请开户，不开放公众注册。
- 登录：正常使用自动恢复会话；切换账户必须重新验证目标账户密码。
- 找回：不提供付费短信、备用邮箱或复杂找回流程；由现有 Supabase 管理员安全重置，
  重置后必须正确处理旧会话与设备登录状态。
- 隔离：两个账户数据完全独立，不开发跨账户共享功能；所有权限由服务端验证，
  不依赖前端隐藏。
- 历史：何（`05cf7b5b34c9325ede1f40c407e1e9da`）与玉（`ccf6b60b4cd8569de4830ddf5f98c51b`）
  的历史完整保留；重复档案 `a8b47cb7-fb63-4200-9970-633759725a8e` 与 `self`
  在真实备份完成后按唯一 ID 安全移除，不迁移至新账户。严禁按姓名合并或删除。
- 健康：本人小米设备数据仅属于何账户；健康数据归属契约与设备接入方统一。
- 界面：账户功能置于设置，不新增底部导航，不增加无必要的状态与确认。
- 旧共享同步入口（`gym_pull` / `gym_push` / 匿名健康读取）在生产切换获批后停止写入并归档，
  不得在未经验证时提前关闭。
