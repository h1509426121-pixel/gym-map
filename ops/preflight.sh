#!/usr/bin/env bash
# Run in a local repository before pushing; the remote PR still runs full regression.
set -euo pipefail
mode="${1:-}"
if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ "$mode" != "--fast" ] && [ "$mode" != "--iteration" ]; }; then
  echo "Usage: bash ops/preflight.sh [--fast|--iteration]" >&2; exit 2
fi
cd "$(dirname "$0")/.."
for f in src/*.js tests/*.mjs tests/isolated/*.mjs; do node --check "$f"; done
node build.mjs
node --test tests/*.test.mjs
node scripts/sync-activation-function.mjs --check
node scripts/sync-phone-auth-function.mjs --check
python3 -m unittest discover -s tests -p 'test_xiaomi_bridge_matching.py'
if [ "$mode" != "--iteration" ]; then
  python3 -m unittest discover -s tests -p 'test_release*.py'
fi
python3 ops/release_checks.py web dist
if [ "$mode" = "--fast" ]; then
  echo 'Fast local preflight passed; full exact PR CI remains mandatory.'
  exit 0
fi
if [ "$mode" != "--iteration" ] && { [ ! -x node_modules/.bin/eslint ] || [ ! -d node_modules/globals ] || [ ! -d node_modules/playwright ]; }; then
  bash ops/install-test-tools.sh
fi
./node_modules/.bin/eslint --config ops/test-eslint.config.mjs 'tests/*.mjs'
echo 'Preflight passed; review generated dist and run the isolated browser regression before submitting.'
