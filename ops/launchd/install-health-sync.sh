#!/usr/bin/env bash
# Install and enable the hourly Xiaomi health sync. Safe to re-run.
set -euo pipefail
if [[ $# != 1 || $1 != --enable ]]; then
  echo "真实备份恢复、正式账户核对和生产写入授权通过后，才可使用 --enable 启用。" >&2
  exit 2
fi
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
PY="/Users/mac/EasyPro-mifit-venv/bin/python"
PLIST="$HOME/Library/LaunchAgents/com.easypro.health-sync.plist"
SERVICE="easy-pro-health-ingest"
OWNER_SERVICE="easy-pro-health-owner"

fail() { echo "缺少: $1" >&2; exit 1; }
[ -x "$PY" ] || fail "Python 解释器 $PY"
[ -f "$REPO/scripts/xiaomi_sync_bridge.py" ] || fail "桥接脚本"
"$PY" -c "import mifit" 2>/dev/null || fail "mifit 依赖"
"$PY" -c "import psycopg" 2>/dev/null || fail "psycopg 依赖"
"$PY" -c "import fcntl" 2>/dev/null || fail "fcntl"
security find-generic-password -s "$SERVICE" >/dev/null 2>&1 || fail "钥匙串凭据 $SERVICE"
security find-generic-password -s "$OWNER_SERVICE" >/dev/null 2>&1 || fail "钥匙串预期 owner $OWNER_SERVICE"
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/.mifit"
chmod 700 "$HOME/.mifit"
sed "s#/Users/mac/gym-map#$REPO#g" "$REPO/ops/launchd/com.easypro.health-sync.plist" > "$PLIST"
chmod 600 "$PLIST"
launchctl bootout "gui/$(id -u)/com.easypro.health-sync" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl enable "gui/$(id -u)/com.easypro.health-sync"
echo "已安装并启用: $PLIST"
echo "生产同步已启用；首次执行结果须通过后台记录核验。"
