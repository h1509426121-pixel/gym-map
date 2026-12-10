#!/usr/bin/env bash
# Install and enable the hourly Xiaomi health sync. Safe to re-run.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/com.easypro.health-sync.plist"
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/.mifit"
sed "s#/Users/mac/gym-map#$REPO#g" "$REPO/ops/launchd/com.easypro.health-sync.plist" > "$PLIST"
chmod 600 "$PLIST"
launchctl bootout "gui/$(id -u)/com.easypro.health-sync" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl enable "gui/$(id -u)/com.easypro.health-sync"
echo "installed: $PLIST"
echo "requires EASY_HEALTH_INGEST_DSN in the launchd environment"
