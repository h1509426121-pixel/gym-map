# Easy Pro Typography Specification · 3.8.32

## References
- Apple HIG Typography: https://developer.apple.com/design/human-interface-guidelines/typography — hierarchy, legibility, system fonts, scalable text.
- Carbon Typography: https://carbondesignsystem.com/elements/typography/overview/ — semantic tokens and productive typography.
- Material 3: https://m3.material.io/styles/typography/type-scale-tokens — Android role consistency.
- Fluent 2: https://fluent2.microsoft.design/typography — cross-platform roles.
- W3C CLREQ: https://www.w3.org/TR/clreq/ — Chinese mixed-script layout (working draft).
- WCAG 2.2: https://www.w3.org/TR/WCAG22/ — AA target, especially 1.4.3, 1.4.4, 1.4.10, 1.4.12.

Numbers below are local engineering choices, not claimed Apple specifications.

## Tokens
Single authority: src/typography.css. Sizes are root-relative: small 12, metadata 13, action 14, body 16, section 18, title 28 CSS px at 16px root. Metrics 20/24/32. Weights 400/500/600/700. Line heights 1/1.2/1.35/1.5/1.6: single only for compact numeric/icon layout; body 1.5. Chinese tracking defaults to zero. Native system sans first, no bundled SF or external font downloads. Tabular numerals only in aligned numeric data.

## Rules
Use semantic variables for CSS font-size, font-weight, line-height, letter-spacing, font-family. Do not append one-off overrides. Prefer reflow, wrapping, progressive disclosure, and scrolling over shrinking text. Preserve 44 CSS px project touch target. SVG map/chart labels use their coordinate system and need actual-size checks; diagnostic monospace is a named exception. Existing selector cascade is preserved during migration; remove obsolete selectors only after regression verification. No changes to data schema, records, app behavior or icon paths.

## Single owner
`src/styles/typography-roles.css` is the only stylesheet that may declare font-size, font-weight, line-height, letter-spacing, font-family or font. Every rule in it is registered in `docs/design/typography-roles.json` and is either
- a **role binding**: `{"role","selectors","properties"}` — the selectors take the named role's size, weight, leading and tracking tokens (`--ep-role-*-size`, `--ep-weight-role-*`, `--ep-leading-role-*`, `--ep-tracking-normal`); a binding may apply the subset of properties it needs so inherited context is preserved, or
- a documented **exception**: `{"selectors","declarations","reason"}` — only the document/form font source (`--ep-font-family`), the `inherit` form-control reset, the diagnostic monospace shorthand (`--ep-diagnostic-font`) and floorplan coordinate text (`"coordinate": true`, base weight tokens because the label size is authored in SVG coordinate units).
`dynamic` registers the JavaScript font writes that derive from a role (Canvas chart axes) or from coordinate units (floorplan labels). No other file may declare typography, and no selector may declare the same property twice in the same context.

## Acceptance
Build automatically runs `scripts/check-typography.mjs`. It fails with a non-zero exit code when the role file differs from the registry, when a role or exception token is undefined, when any other `src/styles/*.css` file declares typography, when a selector declares the same typography property twice, when `src/index.html` carries an inline font style or inline font declaration, or when `src/**/*.js` writes a font property that is not registered in `dynamic`. It does not prove visual quality or WCAG conformance. Inspect training, map, nutrition, data, settings, dialogs in light/dark iOS/Android at 320/360/390/430 CSS px, 200% text enlargement and WCAG text spacing overrides; verify contrast (4.5:1 normal text, 3:1 large text), long Chinese names, mixed numbers and units. Map/chart two-dimensional reflow exceptions do not extend to controls. Do not claim visual accessibility signoff until tested.

## Semantic roles (3.8.32 → single owner)
The role registry in typography-roles.json binds every typography declaration in the app to a role; old competing typography declarations were migrated out of their selectors and dead duplicates were removed. Base scale remains stable. A separate 20 CSS px detail-heading role avoids coupling titles to metrics. Roles added by the convergence: caption, caption-strong, caption-bold, footnote, helper, action-strong, action-bold, action-compact, advice, meta-compact, note, copy, body-bold, section-bold, profile-large, stepper, step-glyph, glyph, glyph-large, primary-action, submit, state-title, nav-selected, tab-selected. The nav role weight follows the 3.9.3 design system (regular inactive, semibold active). These are local engineering choices, not Apple size mandates. Recovery screens remain independent by design. Browser regression does not establish native Dynamic Type support or full WCAG AA conformance.

## Coordinate typography and large text
Chart labels use the semantic axis role at rendered width, system fonts, theme colors and DPR-scaled Canvas backing pixels. Floorplan labels have explicit code/area/name/structure/auxiliary roles and retain authored coordinate sizes to protect geometry; low-priority structural and auxiliary annotations hide at very small map scale. Coordinate units are not CSS pixels. Large-text flow activates at a 24 CSS px root font. This is a web adaptation, not a claim of native Dynamic Type support. Recovery pages remain independently readable by design.

- Map overview labels use regular weight, a common small-size ceiling, measured width and semantic wrapping (坐姿 / 腿弯举, 站姿 / 侧平举); no mechanical single-character breaks or mandatory codes. At fit-to-floor scale the physical width may limit readability: use existing zoom and full-name search, not distorted text or arbitrary rearrangement. Reading-scale labels may reveal the full catalog name.
