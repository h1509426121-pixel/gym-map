# Easy Pro — state, format and layout contract (3.8.38)
Read with INTERACTION_SPEC.md and TYPOGRAPHY_SPEC.md. No changes to personal goals, records or schema.
- EasyPresentation is the shared presentation-only vocabulary. Explicit plan rest -> 今日休息; no fixed plan -> 今日自由安排; recorded actions/sport -> 今日已记录; historical empty stays neutral. No rest inference from missing records. Exactly one status line, at most one useful explanation, one existing primary action. Hide empty containers. A rest or free day is a compact status line, never a card-sized encouragement and never a second page title.
- Existing semantic title/meta/spacing tokens: 24px section and action gap, 8px title/detail, 44px targets. Responsive, not fixed heights. No ornamental cards or extra navigation.
- Training row: name, count, stable 20px completion slot, optional independent 44px map target. Completion does not move counts or dim names. Free-day records do not repeat 额外训练. Plan completed is not session completed.
- Shared format helpers preserve numeric accuracy, units, weight mode, dates and provenance; unknown is — not zero; duration display may be hours/minutes. No grading of health values. Incomplete nutrition remains labelled. Reference ranges remain per date.
- Calendar marks in a stable slot; today and selected independent; shape and accessibility labels distinguish strength and other sports. Neutral unrecorded dates.
- Food suggestions inside add-food disclosure. Water presets exclude primary capacity, undo occupies stable space. Preserve real actions and safety warnings.
- Single layout owner; no stacked gap/margin/padding for one relationship. Use current themes, typography roles and icons. Test 320/360/390/430, large text, dark, reduced motion, and keyboard. No duplicate statuses, layout jumps, inaccessible controls or overflow. Keep regression tests and exact PR release gate.

## Map (3.8.39)
- Map is a training equipment picker. Default view: quiet overview, search/filter, existing navigation. No persistent codes, construction annotations or decorative detail. Visible labels use complete semantic phrases; symbol-only stations retain accessible names and stable IDs. Movable benches are on-demand: default hidden in paint, hit testing and focus, revealed for matching search/filter, selection or applicable training context. Never delete catalog records.
- Selected > switch > search > category > today pending > normal. Do not imply occupancy; preserve exact profile/date/action and existing replacement guards. Retain accessible zoom in filter, whole-floor reset only when zoomed, and compact details. Search results disambiguate duplicate names using stable codes; full catalog name remains available.

- Refreshing the same content must not replace active metric controls, meals or chart nodes. Preserve focus, scroll ownership and user-selected map framing. Only explicit navigation or changed data may move/rebuild the relevant surface.
