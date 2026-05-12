#!/usr/bin/env bash
set -euo pipefail

LABEL="ai.codexchat.gateway"
PLIST="$HOME/Library/LaunchAgents/${LABEL}.plist"
LOG_DIR="$HOME/Library/Logs/CodexChat"
SERVICE="gui/$(id -u)/${LABEL}"

if [[ ! -f "$PLIST" ]]; then
  echo "not installed: $PLIST"
  exit 1
fi

launchctl print "$SERVICE" | sed -n '1,120p'

echo
echo "== stdout tail =="
tail -80 "$LOG_DIR/gateway.out.log" 2>/dev/null || true

echo
echo "== stderr tail =="
tail -80 "$LOG_DIR/gateway.err.log" 2>/dev/null || true

echo
echo "== admin status =="
curl -fsS http://127.0.0.1:4767/api/status || true
echo
