#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci --include=dev --prefer-offline --no-audit --no-fund --fetch-retries=1 --fetch-timeout=20000
