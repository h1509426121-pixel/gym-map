# Scheme C 3.3 design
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

## 3.8.24 — map is the training switch
- One existing map, one recording form. Planned map highlights current/same/curated substitutes; other points remain selectable. Single-action points enter the original recording form directly, multi-action points use the existing action choices. Ambiguous plan ownership has one choice dialog. Occupancy is not inferred.
- Actual exercise, machine and weighing convention remain unchanged; optional set planMoveId identifies the selected target (null = intentional extra). Legacy records retain original allocation; one set can fulfill at most one plan slot. No schema version change or server migration. Same-day preference scoped by actor and original plan; compatible weight/draft remains equipment-specific. Historical editing and ordinary map browsing retain prior behavior.
- Exact generated page, unit and mobile regression required; no physical-device claim before real acceptance.
