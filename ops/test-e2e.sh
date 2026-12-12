#!/usr/bin/env bash
# Run the full browser suites from easy-pro-check.yml against local fixtures.
set -euo pipefail
cd "$(dirname "$0")/.."

node build.mjs
baseline="$(mktemp -d "${TMPDIR:-/tmp}/easy-pro-baseline.XXXXXX")"
trap 'rm -rf -- "$baseline"' EXIT
git archive 8d2e3355cb0593794ba47ff626efcdfa7d4b9c48 dist | tar -x -C "$baseline"

node tests/mobile-smoke.mjs &
mobile_pid=$!
EP_BASELINE_DIST="$baseline/dist" node tests/scheme-c-ui.mjs &
visual_pid=$!
node tests/interaction-gestures.mjs &
interaction_pid=$!
mobile_status=0
visual_status=0
interaction_status=0
wait "$mobile_pid" || mobile_status=$?
wait "$visual_pid" || visual_status=$?
wait "$interaction_pid" || interaction_status=$?
echo "Mobile exit: $mobile_status; visual exit: $visual_status; interaction exit: $interaction_status"
if [ "$mobile_status" -ne 0 ] || [ "$visual_status" -ne 0 ] || [ "$interaction_status" -ne 0 ]; then
  exit 1
fi

node tests/isolated/account-entry.browser.mjs
node tests/isolated/account-register.browser.mjs
node tests/isolated/account-e2e.browser.mjs
node tests/isolated/conflict-review.browser.mjs
node tests/isolated/nutrition-entry.browser.mjs
node tests/update-cross-version.mjs
node tests/isolated/sync-scenarios.browser.mjs
node tests/isolated/health-provenance.browser.mjs
node --test tests/isolated/health-edge-contract.mjs
node tests/isolated/health-sync-sql.db.mjs
node tests/isolated/health-write.db.mjs
# Acceptance: a device that chose "use on this device" must stay usable in account mode.
node tests/audit/local-mode-usable.browser.mjs
# Acceptance: the sign-in page asks the server what it can do before anyone types a password.
node tests/audit/account-config.browser.mjs
