# Easy Pro — permanent interaction and emotional-experience contract (3.8.37)

Scope: all existing screens and future UI modifications. This contract supplements AGENTS.md, TYPOGRAPHY_SPEC.md, ICONOGRAPHY.md and data/release safeguards. It does not authorize changes to personal plans, historical facts, storage schema, account boundaries or goals.

## 1. Product hierarchy
1. Safety and truthful records; 2. predictability and control; 3. frictionless repetition; 4. evidence-based growth; 5. restrained celebration. Decoration is last. Preserve existing navigation and avoid new cards or dialogs unless they remove a proven obstacle.
- Normal quiet; actionable exceptions explicit. No random rewards, streak penalties, forced training completion, leaderboards, guilt or automatic body-weight celebrations.
- A plan is a reference, not a grade. Plan completion is not ending a session; extra sets remain possible without prompting more exercise. Rest and unrecorded days are neutral and distinct. No inferred health or training facts.

## 2. One feedback channel per committed action
- Record group N; after a successful write, next action is N+1 and the feedback belongs to N. Never attach a prior success check to the next action button. Do not announce a success before persistence.
- Ordinary action: single short haptic or visual state; no particle/ribbon effects. True milestone: one local ring and one consolidated message; claim every delivered event once, by profile/date/event. Deleting or correcting facts recalculates derived progress. Delivery keys are not achievement counters.
- Use existing EasyInteraction; motion tokens live in shared-components.css: micro 100ms, state/disclosure 180ms, navigation 240ms, milestone 480ms. Respect prefers-reduced-motion and user haptic/celebration preferences. Long press bypasses repeated number animations. No blanket transition:all or unrelated layout animation.
- One animation owner per property; today's progress JS owns interpolation; CSS must not interpolate it again. Use EasyViewport for needed scrolling. Core controls stay in place for success, undo and ordinary status; true long errors may expand accessibly. Reserve only the compact feedback/source slot, not empty cards.

## 3. Copy and data provenance
- Short concrete action verbs; result first; one status, one source of context. Standard Chinese: 记录第 N 组, 计划已完成, 其他运动, 添加记录, 草稿已恢复. Keep complete accessible names.
- Show a suggestion as suggestion, not a measured result (default 12 reps marked visibly and editable; explicit save required). Prior same-context sets and drafts retain precedence. Never infer weight mode; preserve total/per-side/per-dumbbell/assistance semantics.
- Current-session input follows the most recent same-context set; history shows the same-condition ordinal from the latest earlier matching day, not the last historical set. Exact person, exercise, equipment and weight/per-side semantics are required; missing physical equipment is not proof of a match (unmapped bodyweight is allowed). Beyond the historical group count, show no corresponding set. Known historical warmups and uncertain historical data must not automatically become new input. Keep stored set types and order; do not infer a warmup or work set from weight. No second persistent previous-set preview when the current input and optional reuse action suffice.
- Unknown is —/not recorded, not zero. No fake records. If input is invalid or local write fails, preserve input and give a recovery action. Keep errors and data loss risks explicit; never use positive copy to conceal them.
- Use typography role tokens, tabular numerals, consistent units and existing icons; use 44px target minimum and 52px record-button design target where viewport permits. No arbitrary color palette or new icon family.

## 4. Growth is derived evidence, not an award ledger
- GymRecordCore.growthEligible, growthKey, growthDelta and growthSummary share evidence rules. Match profile, canonical exercise, exact equipment identity, weight mode, per-side semantics, and comparison basis. A known bodyweight timed movement may have no equipment.
- Exclude warmups, estimated/unconfirmed/weight-pending notes, invalid values; require a genuine earlier-day baseline. Higher same-rep weight, higher same-weight reps, lower same-rep assistance, longer comparable duration. Use exact numeric difference and corresponding units. Zero baseline never yields percentage. First entry establishes baseline. No claims about strength from a different apparatus.
- Growth summary uses daily best, actual prior-day baseline, one item per comparable group/type, recomputed from records. Do not award or display permanent counts of delivery keys. Data overview reuses current surface: week and cumulative recorded days/groups, max three recent comparable growth entries, neutral body data.
- Health and trend modules must use shared eligibility for comparable claims; raw incomplete legacy records remain accessible and distinctly labelled. Do not silently reinterpret missing fields or compare incompatible records.

## 5. Nutrition and background state
- Body weight and intake are neutral measurements, not grades; no punitive red on ordinary variation or target overshoot. Never add inferred targets or alter reference goals. Missing nutrition information stays unknown.
- Quick water action updates actual persisted count; no repeated success toast. Keep undo. Success copy should be concise; historical edits retain date context.
- Healthy background sync and normal connection in progress stay quiet. Pending/offline with queued changes remains understandable; persistent cloud failure and local data corruption are explicit and accessible. Distinguish local write from cloud sync; do not claim durability beyond verified state.
- No new schema, dependency, API or database migration for presentation.

## 6. Regression gate
Every UI change must review this contract, test affected normal/error/undo/empty/disabled states, test reduced motion and mobile viewport, and preserve existing data fixtures. Add regression tests for new rules. Do not weaken release CI, skip a failing check, or claim real-device review without evidence. Browser regression checks behavior; physical-device review is still required for optical quality, real keyboard and vibration.

## Local mapless venues
- Venue choice is a low-frequency device preference in Settings. Original map IDs and movement IDs stay unchanged; mapless training uses the same record editor. Custom equipment is identified by an immutable venue-scoped ID in the existing equipmentId field. Unknown equipment is explicitly marked and cannot provide weight prefill, comparable history or growth evidence. Never infer identity by matching names across venues. Local catalogue metadata is included in device backup/restore; cross-device catalogue synchronization is outside this release. Missing metadata on another device must not relabel the record as a mapped station.

## Stable refresh ownership (PR5)
- Camera alone owns center, scale and pending explicit selection visibility. Restore cancels deferred framing; pan and zoom supersede pending framing. A resize must not automatically recenter on the selected apparatus. Keep zoomed world scale during incidental layout changes; overview still fits the full floor.
- Nutrition has a single visible feedback surface per active pane; unchanged derived content keeps its DOM and focus. Meal list and review charts refresh only when their actual inputs change. Do not change recorded values, targets or undo ownership.
- Overview/report reuse the same in-memory snapshot on date/filter-only interactions. Trend series preserve person, canonical movement, exact equipment, mode, side and comparison basis. Unconfirmed conditions may show recorded points but no comparison line or improvement claim. Timed series never combine different conditions into one daily maximum.


## Owner-confirmed UI hierarchy update (2026-12-10)
- Primary destinations are Recovery / Training / Data from left to right. Recovery is a full page using the existing recovery engine and profile-scoped calibration, not a modal; do not repeat the page title inside its content.
- Training History and body measurements are secondary destinations under Data. Data is a full-page overview, not a card nested inside another card; keep one page title and use quiet section dividers.
- The live Training page does not surface warmup suggestions. Preserve existing historical warmup set-type semantics and recovery calculations; this is a presentation change, not record deletion or reinterpretation.
