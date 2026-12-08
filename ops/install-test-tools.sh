#!/usr/bin/env bash
set -euo pipefail
# Tools only; no app dependencies, lockfile or production bundle changes.
timeout --kill-after=10s 120s npm install --no-save --package-lock=false --prefer-offline --no-audit --no-fund --fetch-retries=1 --fetch-timeout=20000 playwright@1.51.1 eslint@9.39.1 globals@16.5.0
