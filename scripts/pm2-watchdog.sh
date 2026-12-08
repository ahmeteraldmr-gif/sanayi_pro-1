#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-3000}"
HEALTH_URL="http://127.0.0.1:${PORT}/sanayipro/api/ping/"

export HOME="${HOME:-/home/$(id -un)}"
export PM2_HOME="${PM2_HOME:-$HOME/.pm2}"
mkdir -p "$PM2_HOME"
LOG_FILE="$PM2_HOME/sanayipro-watchdog.log"

log_msg() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG_FILE"
  if [ -f "$LOG_FILE" ] && [ "$(wc -l < "$LOG_FILE" 2>/dev/null || echo 0)" -gt 200 ]; then
    tail -n 100 "$LOG_FILE" > "${LOG_FILE}.tmp" && mv "${LOG_FILE}.tmp" "$LOG_FILE"
  fi
}

# 1. Check real HTTP health (do NOT rely on `pm2 ping`, which spawns an empty daemon and returns 0)
if command -v curl >/dev/null 2>&1; then
  if curl -fsS --max-time 6 --retry 1 --retry-delay 1 "${HEALTH_URL}" >/dev/null 2>&1; then
    exit 0
  fi
fi

# 2. Load common Node/NVM/cPanel EasyApache/CloudLinux PATH entries (cPanel Cron has a minimal PATH)
if [ -d "$HOME/.nvm/versions/node" ]; then
  LATEST_NVM="$(ls -1 "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1 || true)"
  if [ -n "$LATEST_NVM" ] && [ -d "$HOME/.nvm/versions/node/$LATEST_NVM/bin" ]; then
    export PATH="$HOME/.nvm/versions/node/$LATEST_NVM/bin:$PATH"
  fi
fi

for dir in /usr/local/bin "$HOME"/bin "$HOME"/nodevenv/*/bin "$HOME"/nodevenv/*/*/bin /opt/alt/alt-nodejs*/root/usr/bin /opt/cpanel/ea-nodejs*/bin; do
  if [ -d "$dir" ]; then
    export PATH="$dir:$PATH"
  fi
done

cd "$APP_DIR"

if ! command -v node >/dev/null 2>&1; then
  log_msg "ERROR: node binary not found in PATH=$PATH"
  echo "SanayiPro watchdog: node binary not found in PATH=$PATH" >&2
  exit 1
fi

log_msg "Health check failed on ${HEALTH_URL}; restarting with node $(node -v)..."

PM2_BIN="$APP_DIR/node_modules/.bin/pm2"
if [ ! -x "$PM2_BIN" ]; then
  PM2_BIN="$(command -v pm2 || true)"
fi

if [ -n "${PM2_BIN:-}" ]; then
  "$PM2_BIN" delete sanayipro >/dev/null 2>&1 || true
  "$PM2_BIN" start "$APP_DIR/ecosystem.config.js" --update-env >> "$LOG_FILE" 2>&1
  "$PM2_BIN" save >> "$LOG_FILE" 2>&1 || true
else
  npx pm2 delete sanayipro >/dev/null 2>&1 || true
  npx pm2 start "$APP_DIR/ecosystem.config.js" --update-env >> "$LOG_FILE" 2>&1
  npx pm2 save >> "$LOG_FILE" 2>&1 || true
fi

log_msg "Restart command finished."
