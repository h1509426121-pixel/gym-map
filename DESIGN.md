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
