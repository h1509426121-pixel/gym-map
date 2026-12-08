# Easy Pro — current source map
This is an entry-point map, not a copied source tree or a fixed line-number index. Use `python3 ops/dev.py locate "literal" --task "request"` to get current locations from the checkout. The same routing data is in [routes.json](docs/development/routes.json). Read the actual target before editing.

| Scope | First source | Related source / contract |
|---|---|---|
| Page shell, markup | src/index.html | src/styles.css; EasyViewport / EasyInteraction in actual source |
| Typography | src/typography.css, src/typography.js | src/styles.css; docs/design/typography-roles.json; docs/design/TYPOGRAPHY_SPEC.md |
| Icons | src/icons.js | src/index.html; docs/ICONOGRAPHY.md |
| Map / equipment | src/map.js, src/map-catalog.js | floorplan.svg, equipment.json |
| Training / log / actor-date state | src/journal.js | src/record-core.js; use exact function search |
| Plan | src/plans.js | src/journal.js, src/record-core.js |
| Nutrition / sleep / water | src/journal.js, nested health module | src/record-core.js; renderTargets, renderReview, renderMeals |
| History and charts | src/journal.js, src/measurements.js | drawTrend, epChartMetrics, renderReview |
| Settings / recovery / snapshots | src/app-settings.js | src/journal.js; protected data rules |
| Build | build.mjs | marker expansion from src; never manually maintain dist |
| Tests | tests/*.test.mjs | tests/mobile-smoke.mjs, tests/scheme-c-ui.mjs, tests/ui-driver.mjs |
| Web release | ops/release_pr.py, ops/pages_release.py | ops/pr_regression_proof.py, .github/workflows/easy-pro-check.yml |
| Development workflow | ops/dev.py | AGENTS.md, docs/development/workflow.md |

## Architecture boundaries
Existing native JS, CSS, SVG, localStorage schema 1 and service worker are retained. The production journal is still a large IIFE; do not pretend its nested closures are separate modules. Extract pure logic to src/record-core.js first, then isolate one rendering domain at a time with explicit dependencies and fixtures. CSS: identify real cascade/specificity and move one owner at a time, preserving computed styles and source order. Neither extraction should be bundled into an unrelated visual edit. Do not change IDs, data shapes, viewport ownership or canonical release path merely to shorten files.

## Current state is computed, never manually duplicated
`python3 ops/dev.py status` prints local HEAD, branch, recorded base/PR, version and changed paths. Use GitHub's exact workflow runs and public verification for remote state. Persistent architecture decisions: AGENTS.md, docs/development/contract.md, DESIGN.md, PRODUCT.md, docs/reliability.md. Release failure ledger: docs/web-release-incidents.md.
