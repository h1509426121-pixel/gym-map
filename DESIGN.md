# Scheme C 3.3 design

Historical design/product decision ledger. Current source, AGENTS.md and dedicated current contracts take precedence over superseded candidate descriptions. For target locations use PROJECT_MAP.md.

Native HTML/CSS/JS only. Semantic theme aliases in src/styles.css; 44 CSS px high-frequency targets, 48px save; visible focus, tabular numbers, reduced motion. Settings fixed header with normal-flow scrolling cards. Map stage respects 1920:1145 drawing. Verify 320/360/390/430, landscape, large text and real OPPO; do not claim blanket WCAG compliance before rendered checks. Legacy component colors not fully migrated.

Second batch: one global person footer including map; settings becomes full-screen on phones; plan and history actions use progressive disclosure. Retain unique IDs and existing event handlers.

3.3.1: soft neutral filled fields with subtle boundaries, strong focus ring (not blanket WCAG claim); all disclosures trailing linear chevron; slider settings icon; one primary CTA at a time; consistent week category captions, separate today/recorded indicators; map category single horizontal row and flexible canvas without SVG distortion. Shared historical equipment code appears once; mixed points retain per-row IDs. Preserve data exports, remove GPT-specific report copy entirely.

3.3.2 candidate: page title and local date/context replace the persistent product wordmark. Browse footer and recording footer are mutually exclusive. Header identity supports tap/long press; keep current training person visible in the form. Backfill has explicit amber notice. Validate real keyboard/insets and both themes before release.

3.3.3: remove the rest timer and RIR controls rather than merely disabling them. Keep one save action, no forced finish; use Return for exiting recording. Keep historical fields intact, remove unsolicited health advice from daily view.

## 3.5.0 theme and density
Pantone 2027 Aqua Splash (14-4812) and WGSN/Coloro 2026 Transformative Teal (092-37-14): #85CED1 and #0F5C63 are third-party screen approximations, not official spot-color conversions. Aqua selection, dark teal action; maintain contrast in both themes. Three tabs, 44px normal controls, 48px primary. Health totals beside the relevant record, no duplicate overview. Preserve existing backup mechanisms. Sources: https://www.pantone.com/color-of-the-year/2027 ; https://coloro.com/key-colors ; https://pantonecolors.co/pantone/14-4812/ ; https://freecolorpickeronline.com/transformative-teal/ .

## 3.8.19 — Home & training execution simplification
- One screen, one primary task: Today's Training owns execution and logging; Weekly Plan owns schedule viewing/editing; Recording owns active set entry only.
- One primary entry per function: remove duplicate bottom start CTA, remove home-row `+1 set` buttons (keep `#journal-add-one` inside `#journal-entry`), remove standalone `模板管理` card (keep reset inside plan editor), and remove redundant `<` back button on `数据 -> 身体`.
- Compact first-screen hierarchy: single-row collapsible warm-up bar (title「热身」, button「完成」, default collapsed, unified 3-row action/dose template without bullets, optional completion, hidden on rest days), merged today title + total set count + thin progress bar, clean movement rows (name, reps, count, map pin icon), single bottom `＋ 添加动作` button, and in-entry `替换动作` switch.
- Training-internal horizontal swipe switches exclusively between `今日训练` and `每周计划`; cross-module navigation (`营养` / `训练` / `数据`) uses the bottom tab bar.

## 3.8.20 — Recording-first cognitive & tap reduction
- **Unique information**: never repeat the same status, set values on the primary save button (`完成第 N 组`), or duplicate warm-up completion state (`热身` title stays constant, button toggles `完成` / `✓ 已完成`).
- **No fabricated targets**: unplanned extra movements show recorded set counts (`加练 · N 组`) without inventing a 3-set goal.
- **Auto-prefill & minimal history**: pre-fill comparable previous set values automatically (without auto-saving), display the matching set index in `#journal-last`, and tuck the full prior set list inside `查看全部`.
- **Progressive disclosure across modules**:
  - Other sports: keep name & duration primary; move intensity & note into `更多`.
  - Weekly plan: auto-infer main muscle category from title/moves unless overridden, default rotation to shared, keep concise action verbs (`编辑`, `保存`, `恢复默认`, `用于今天`, `自由日`), and omit generic/resting boilerplate notes.
  - Nutrition: keep one quick-add water button (`＋555 ml` or saved personal cup), surface frequent foods directly on `#health-food-card`, collapse saved nutrition bases, distinguish `独立补充记录`, and show sleep as `睡眠 X.Xh`.
  - Body measurements: show core metrics (`体重`, `体脂率`) by default, fold secondary metrics into `更多身体指标`, replace 6 trend buttons with a remembered single metric `<select>`, and keep save confirmation concise (`已保存`).

## 3.8.21 — Map details single scroll owner & 15 permanent design rules
- **Equipment map layout & gestures**: `.details-content` is the sole vertical scroll owner inside `#details`; `.details-footer #record-equipment` stays pinned (`>= 48px` height); `.map-controls` floats inside `.map-card .stage`; horizontal swipe attaches strictly to `.details-heading` (never `.details-content`); landscape (`orientation: landscape` and `max-height: 500px`) splits `.stage` and `#details` side by side.
- **Equipment details (`#details`)**: remove `#details-progress` browse index and redundant person name / confirmed weighing mode from `#details-record-context`; show unconfirmed mode (`计重方式待确认`) when needed and real `上次 ...` records; keep `#details-more` collapsed by default.
- **Movement picker (`#journal-picker`)**: default view shows `最近练过`, user-defined `自定义动作` (when present), and `常用动作` without raw equipment dumps; searches render one unified `搜索结果` group deduplicated by canonical ID and movement name; remove `练过`/`未练过` noise tags; prefer compatible machines cleanly.

### 15 Permanent Design Rules (Mandatory for all future features)
1. **已知不问**：系统知道的信息不重复询问。
2. **重复不留**：同一信息只展示一次。
3. **低频不占**：低频功能不占用高频空间。
4. **无用不建**：无实际价值的功能不增加。
5. **习惯记忆**：已知用户偏好自动复用。
6. **操作最短**：减少完成真实任务所需步骤。
7. **正常安静**：正常状态不反复提示。
8. **异常明确**：错误信息准确、可处理。
9. **布局稳定**：内容不遮挡、不跳动、不裁切。
10. **手势独立**：滚动、缩放、切换不得冲突。
11. **底层统一**：不允许长期依赖临时补丁。
12. **安全不减**：简化界面不得降低数据可靠性。
13. **记录真实**：禁止自动编造训练、营养和体测数据。
14. **触控可靠**：不得为了视觉紧凑而缩小必要触控区域。
15. **可访问性**：保留合理字体、对比度、焦点及无障碍语义。

## Apple-aligned foundation candidate (3.8.22)
- Consolidate obsolete 3.4 type/spacing tokens into the existing shared component root. Reuse semantic theme colors; do not introduce a third palette or parallel UI toolkit.
- Design targets: title 26 CSS px, section 18, body 16 at default text scale; 44px high-frequency hit area and 48px primary action. Warm-up completion, replacement, equipment source and measurement selector consume the shared target token. Long source names wrap instead of truncating. Preserve the 3.8.21 map layout and EasyViewport ownership.
- Regression gates: token ownership unit test and rendered touch-target assertions in scheme-c-ui. Real device acceptance and full CI remain required before release. No data/schema changes.

## 3.8.23 — Delight feedback
- Training save success alone may trigger noninteractive animation (maximum 740ms); existing haptic/check retained. Ordinary random feedback 15% after two saves, 45s cooldown, varying effect. Milestones take priority, deduplicated per local day; edit/backfill/failed save never celebrate.
- Use actual plan status transitions; compare only known same equipment, exercise, person, counting mode and repetitions. No guessed PRs for assisted/timed/unknown equipment. No points, streak pressure or manufactured training. Optional celebration toggle under Appearance, system reduced motion respected. No data/schema changes or dependencies.

## 3.8.24 candidate — contextual equipment switch, phase 1
Keep existing recording form and map. Selected equipment label opens contextual map; same action and existing explicit plan alternative are highlighted, other points remain selectable. Unambiguous map selection enters the existing form; multi-action station uses existing choices. Cancel returns to original equipment. No inferred new cross-action credit, no schema or backend changes. Broader curated substitution/explicit per-set plan attribution remains pending. Verify on physical device before release.

## 3.8.25 — Global information hierarchy
- Keep raw equipment names, IDs, aliases, history, exports and units untouched. Display-only names remove redundant location suffixes; source-code search remains. Collapse category filters behind one accessible control; contextual map uses compact labeled legend and full overview, preserves ordinary detail browsing and original recording form.
- Show one plan progress count; actual surplus remains visible. Do not replace explicit save or hide unknown, incompatible, historical, offline, destructive or failure states. Normal input-origin feedback expires; no duplicated next-action CTA. Food rows group actions under one menu; empty meal subtitles are absent; estimated values remain marked.
- Use one visible owner for each fact, concise contextual labels, no empty reserved blocks, same data meaning across pages; retain full accessible labels and warnings. No data/schema/backend changes. Remaining: verify mobile layout, physical device, all edge cases; broader alternate movement attribution unchanged.

## 3.8.27 — removal-first recording UI
- Retire unused start dock, duplicate hidden controls, map scope/location placeholders and their CSS/event references. Remove optional warmup completion state; keep collapsed guidance only. Keep scheduled action order stable; render actual/target once while progress remains capped to target.
- Retain comparable-only autofill, immutable actor/date context, original plan/history schema and recovery safeguards. Compact previous-set reference and move optional machine settings after core input. Weekly plan does not show execution markers. Edit targets without duplicating group counts; select once to add a nonduplicate movement; retain explicit save and protect dirty editor on close. Keep advanced options available. Map locates by focusing, not immediately resetting; settings show version/update behind About, with update notices still active. Remove obsolete rules at their source rather than append overriding layers. Physical device verification and real equipment configuration remain separate.

## 3.8.28 quiet-experience foundation
Use one map toolbar with search, all/category list and visible filter state; category grid wraps without clipped chips. Search narrows the selected category instead of clearing it; fit-to-map only changes camera. The map shortcut is stable across the two training panes. Weekly plan shares page gutters, fixed weekday baselines, plain list rows and right-aligned targets; selected and today have separate semantics. The recording preview follows the same comparable-history precedence as the prefill. Keep source records, history, drafts, explicit writes, restore and cloud contracts intact. No new database fields or account changes. Browser/physical acceptance required; this is the first scoped phase, not a rewrite of nutrition/data/measurement workflows.

## 3.8.29 map intent and spatial stability
One search/filter entry; category and result overlays do not resize the map. Ordinary browsing state is saved separately from locate/switch tasks. Current and same-movement stations may switch directly; planned alternatives require an explicit differently named CTA; unrelated/storage stations cannot replace a training movement. Revalidate actor, day, and current plan before switching; use existing comparable-only prefill/drafts. Preserve map pixel scale on detail/layout changes, minimally pan to keep selection visible, and reset only on explicit navigation intent or fit. Recent/pending suggestions are derived from mapped records and actual current plan, never availability predictions. No schema or cloud changes. Verify mobile geometry, search, switch and public bytes before publication.

## 3.8.30 — Iconography foundation
Mandatory source of truth: [ICONOGRAPHY.md](docs/ICONOGRAPHY.md). Pinned Lucide 0.456.0, 24 grid/2-unit strokes/currentColor, 16/20/24 display sizes, 44px independent touch targets, accepted nutrition/data and one original training candidate. One local registry, structural chevrons from the same registry, no duplicate overflow disclosure, no unrelated feature or data changes. Physical optical acceptance remains separate from regression.

## 3.9.3 — Unified design system (Framework7 8.3.4)
- **Dependency**: Framework7 Core 8.3.4 (MIT, Copyright 2014-2024 Vladimir Kharlampidi), pinned in package.json and bundled locally at build time by `scripts/bundle-framework7.mjs`; no CDN, no React/Vue, no second UI framework. The CSS theme is global; the JS adapter (`src/ui-adapter.js`) boots lazily for toast/preloader only. Router and touch ownership stay with EasyViewport/EasyInteraction; F7 never becomes a second navigation owner.
- **Tokens**: single source `src/styles/design-system.css` (`--ep-*`), mapped onto `--f7-*` iOS variables. Light: canvas `#F2F2F7`, surface `#FFFFFF`, brand `#007AFF`, primary text `#1C1C1E`, secondary `#636366`, tertiary `#8E8E93`, separator `#E5E5EA`. Dark uses independent semantic values, never a filter/inversion. 16px page gutter, 16px card radius and padding, 12–16px section gap, 4/8px base spacing, 44px minimum target, 22–24px action icons, 12px list radius.
- **Type**: system stack including PingFang SC; page title 32/700, section 22/600, module 20/600, body 16–17px, meta 14–15px, caption 12–13px. No page-level font invention.
- **Motion**: tap 100ms, tab/state 180ms, disclosure 220ms, push/pop 280ms, dialog 280ms, sheet 300ms; `cubic-bezier(.32,.72,0,1)` enter and ease-out exit; 120ms press feedback. Respect `prefers-reduced-motion`; no stagger, spring, flashing, or animation that blocks repeated input.
- **Components**: `.ep-page`, `.ep-page-heading`, `.ep-group`, `.ep-group-label`, `.ep-list`, `.ep-row`, `.ep-row-icon`, `.ep-row-value`, `.ep-row-chevron`, `.ep-card`, `.ep-button`, `.ep-toggle`, `.ep-status`, `.ep-progress`, `.ep-empty`, `.ep-skeleton`; tab bar is `.app > .view-switch`. One implementation per role, all with normal/pressed/selected/disabled/loading/error states. No nested cards, no oversized standalone entry cards.
- **Navigation**: exactly three first-level tabs (身体/训练/数据) in a classic iOS tab bar; Settings, map, movement detail, history and other second-level surfaces hide the tab bar. Browser back and in-app back share one history owner. No duplicate stack pushes, blank returns or double closes.
- **Gestures**: native vertical scrolling; horizontal swipe only on training panes and map heading; no global `preventDefault`; edge-swipe back stays off because the SPA history owns back; dialogs dismiss explicitly (button/confirm) and sheets do not grab drag gestures that conflict with map or charts. Returning restores scroll position and draft state.
- **Scope**: training, body/recovery, data, settings and all existing secondary pages/dialogs inherit the tokens (account, trainee management, movement detail/edit, records, history, weekly plan, venue/map, measurements, health device, sync, backup, update, appearance, privacy). No new unimplemented entries, no data/schema/ID/sync/backup/update changes.
- **Evidence**: `tests/design-foundation.test.mjs`, `tests/source-bundle.test.mjs`, `tests/mobile-smoke.mjs`, `tests/scheme-c-ui.mjs`; light/dark screenshots in `test-artifacts/`. Real-device checks that were not run are reported as unverified.

