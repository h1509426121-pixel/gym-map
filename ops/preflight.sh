#!/usr/bin/env bash
# Run in a local repository before pushing; the remote PR still runs full regression.
set -euo pipefail
cd "$(dirname "$0")/.."
for f in src/*.js tests/*.mjs; do node --check "$f"; done
node build.mjs
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -p 'test_release*.py'
python3 ops/release_checks.py web dist
if [ ! -x node_modules/.bin/eslint ] || [ ! -d node_modules/globals ] || [ ! -d node_modules/playwright ]; then
  bash ops/install-test-tools.sh
fi
./node_modules/.bin/eslint --config ops/test-eslint.config.mjs 'tests/*.mjs'
echo 'Preflight passed; review generated dist and run the isolated browser regression before submitting.'
