# Easy Pro — current source map
This is an entry-point map, not a copied source tree or a fixed line-number index. Use `python3 ops/dev.py locate "literal" --task "request"` to get current locations from the checkout. The same routing data is in [routes.json](docs/development/routes.json). Read the actual target before editing.

| Scope | First source | Related source / contract |
|---|---|---|
| Page shell, markup | src/index.html | src/styles/shell-map-base.css; src/styles/viewport.css |
| Typography | src/typography.css, src/typography.js | src/styles/typography-roles.css; docs/design/typography-roles.json; docs/design/TYPOGRAPHY_SPEC.md |
| Icons | src/icons.js | src/styles/icons.css; src/index.html; docs/ICONOGRAPHY.md |
| Map / equipment | src/map.js, src/map-catalog.js | floorplan.svg, equipment.json |
| Training / log / actor-date state | src/journal/recording-input.js, src/journal/daily-execution.js | src/journal.js; src/record-core.js |
| Plan | src/plans.js | src/journal.js, src/record-core.js |
| Nutrition / sleep / water | src/journal/nutrition.js | src/record-core.js; renderTargets, renderReview, renderMeals |
| History and charts | src/journal/history-calendar.js, history-report.js, trend.js | src/journal/chart-observer.js; src/measurements.js |
| Settings / recovery / snapshots | src/app-settings.js | src/journal.js; protected data rules |
| Sync conflict UI | src/sync-conflict-ui.js | src/styles/sync-conflict.css; window.EasySyncConflicts in src/account/account-cache.mjs; docs/development/sync-conflict-protocol.md |
| Build | build.mjs | scripts/source-bundle.mjs assembles source fragments, then expands page markers; never manually maintain dist |
| Tests | tests/*.test.mjs | tests/mobile-smoke.mjs, tests/scheme-c-ui.mjs, tests/ui-driver.mjs, tests/sync-conflict-ui.test.mjs |
| Web release | ops/release_pr.py, ops/pages_release.py | ops/pr_regression_proof.py, .github/workflows/easy-pro-check.yml |
| Development workflow | ops/dev.py | AGENTS.md, docs/development/workflow.md |

## Architecture boundaries
Existing native JS, CSS, SVG, localStorage schema 1 and service worker are retained. The production journal is still a large IIFE; do not pretend its nested closures are separate modules. Extract pure logic to src/record-core.js first, then isolate one rendering domain at a time with explicit dependencies and fixtures. CSS: identify real cascade/specificity and move one owner at a time, preserving computed styles and source order. Neither extraction should be bundled into an unrelated visual edit. Do not change IDs, data shapes, viewport ownership or canonical release path merely to shorten files.

## Current state is computed, never manually duplicated
`python3 ops/dev.py status` prints local HEAD, branch, recorded base/PR, version and changed paths. Use GitHub's exact workflow runs and public verification for remote state. Persistent architecture decisions: AGENTS.md, docs/development/contract.md, DESIGN.md, PRODUCT.md, docs/reliability.md. Release failure ledger: docs/web-release-incidents.md.

## Source composition (behavior-preserving first stage)
`src/styles.css` is the ordered CSS entry. `src/styles/` has nine files (base shell/map, base journal, historical daily and Scheme C overrides, shared components, viewport, feature layout, icons and typography roles). The build replaces each declared include with exact source bytes. CSS cascade, specificity and historical order are unchanged. `src/journal.js` remains the runtime scope and state owner; eight fragments under `src/journal/` are compiled back into that exact scope. These are source-level modules, not independent runtime modules; moving them does not make the closures independently callable. Prefer reading the relevant fragments, then exact dependent symbols, rather than the entire assembled script. The typography checker and static tests read the same assembled sources as the build. New fragments require an explicit owner in scripts/source-bundle.mjs and source-bundle tests; no runtime fetches or new dependencies. Future deduplication or extraction of pure logic is a separate tested behavior change, not silently part of this mechanical split.

## Map ownership (3.8.33)
Map is the training feature's visual equipment picker, not a global controller. src/map.js consumes injected read-only training context and emits a choice/return; src/app-navigation.js owns page navigation, GymJournal mounting and recording transitions. src/styles/map.css owns map palette, labels and visible state; floorplan.svg preserves geometry and source annotations with standalone fallbacks. Geometry is world-space; all station identities and stable codes remain in the catalog. Default rendering uses semantic names, recognizable symbols or on-demand visibility; codes do not occupy overview label space. The orientation redraw suppresses construction annotations and A–G zone labels without changing survey source, equipment IDs or positions. Whole-floor fit is the initial/reset view; search focuses to reading scale. No floating label cards. At phone-size full fit the floor is necessarily a miniature, so gesture zoom and searchable full names remain essential. The map is an equipment picker, not a construction drawing. Map render observers are active only while displayed. See tests/map-picker.test.mjs and the map browser suite. Device locations are schematic, not independently surveyed.

## Phone schematic (3.8.35)
The app uses a separate portrait presentation layer in src/map.js. The raw floorplan SVG and equipment.json remain unchanged. Every original station ID has an authored horizontal name and non-overlapping presentation footprint. The primary north/south aisle lies to the right of 背07 and 肩03; 臀02 and 背10 use ordinary adjacency. The three other major aisle bands remain clear. The schematic is not a surveyed distance map. Pending station outlines are derived only from the current person's plan suggestions; selected, filter and switch states take precedence. The suggestion strip and compact detail sheet reuse existing training entry and previous-weight logic. No occupancy or completed-station inference is introduced. Phone overview is width-limited; zoom remains available for full names. 

## Map refinement (3.8.36)
Portrait canvas fills available height and uses actual dimensions. Search and filter share the bottom action row; recent equipment appears only in search, next pending item only when relevant. Default overview hides floating zoom; filter offers accessible zoom. Category selection highlights first, with an optional list. Single tap selects without forcing zoom. Source equipment IDs, names, codes, and records remain unchanged.

## Quiet map (3.8.39)
One map presentation policy in src/map.js controls rendered visibility, labels, hit testing and keyboard access. Three movable benches remain catalog/search/record objects but do not paint in the default view. Smith and bar storage use simple symbols. Default browsing is neutral; today context, search, filter and switch use existing training data and the same coordinates. No record or schema changes.
