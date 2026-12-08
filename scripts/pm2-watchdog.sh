#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-3000}"
HOSTNAME="${HOSTNAME:-127.0.0.1}"
HEALTH_URL="http://127.0.0.1:${PORT}/sanayipro/api/ping/"

export HOME="${HOME:-/home/$(id -un)}"
export PM2_HOME="${PM2_HOME:-$HOME/.pm2}"
mkdir -p "$PM2_HOME"

LOG_FILE="$PM2_HOME/sanayipro-watchdog.log"
APP_LOG="$PM2_HOME/sanayipro-app.log"
PID_FILE="$PM2_HOME/sanayipro.pid"

log_msg() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG_FILE"
  if [ -f "$LOG_FILE" ] && [ "$(wc -l < "$LOG_FILE" 2>/dev/null || echo 0)" -gt 200 ]; then
    tail -n 100 "$LOG_FILE" > "${LOG_FILE}.tmp" && mv "${LOG_FILE}.tmp" "$LOG_FILE"
  fi
}

# 1. Check real HTTP health first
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

NODE_BIN="$(command -v node || true)"
if [ -z "$NODE_BIN" ]; then
  log_msg "ERROR: node binary not found in PATH=$PATH"
  echo "SanayiPro: node binary not found in PATH=$PATH" >&2
  exit 1
fi

if [ ! -f "$APP_DIR/.next/BUILD_ID" ]; then
  log_msg "ERROR: .next production build missing. Run npm run build first."
  echo "SanayiPro: .next/BUILD_ID missing! Run 'npm run build' first." >&2
  exit 1
fi

# 3. Clean up any dead/previous PID from PID file
if [ -f "$PID_FILE" ]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    kill "$OLD_PID" 2>/dev/null || true
    sleep 1
    kill -9 "$OLD_PID" 2>/dev/null || true
  fi
  rm -f "$PID_FILE"
fi

# 4. Prefer locally installed PM2 if present (NEVER run `npx pm2` which prompts '(y)' or downloads from npm)
PM2_BIN="$APP_DIR/node_modules/.bin/pm2"
if [ ! -x "$PM2_BIN" ]; then
  PM2_BIN="$(command -v pm2 || true)"
fi

if [ -n "${PM2_BIN:-}" ]; then
  log_msg "Restarting via local PM2 ($PM2_BIN) with node $($NODE_BIN -v)..."
  "$PM2_BIN" delete sanayipro >/dev/null 2>&1 || true
  "$PM2_BIN" start "$APP_DIR/ecosystem.config.js" --update-env >> "$LOG_FILE" 2>&1
  "$PM2_BIN" save >> "$LOG_FILE" 2>&1 || true
else
  log_msg "Starting server.js directly with $NODE_BIN ($($NODE_BIN -v))..."
  export NODE_ENV=production
  export PORT
  export HOSTNAME
  if [ -f "$APP_LOG" ] && [ "$(wc -l < "$APP_LOG" 2>/dev/null || echo 0)" -gt 500 ]; then
    tail -n 200 "$APP_LOG" > "${APP_LOG}.tmp" && mv "${APP_LOG}.tmp" "$APP_LOG"
  fi
  if command -v setsid >/dev/null 2>&1; then
    setsid nohup "$NODE_BIN" "$APP_DIR/server.js" >> "$APP_LOG" 2>&1 </dev/null &
  else
    nohup "$NODE_BIN" "$APP_DIR/server.js" >> "$APP_LOG" 2>&1 </dev/null &
  fi
  echo $! > "$PID_FILE"
fi

# 5. Wait up to 12 seconds for Next.js to bind port 3000 and answer HTTP 200
if command -v curl >/dev/null 2>&1; then
  for _ in $(seq 1 12); do
    if curl -fsS --max-time 2 "${HEALTH_URL}" >/dev/null 2>&1; then
      log_msg "SanayiPro is UP and healthy (${HEALTH_URL})."
      echo "SanayiPro basariyla baslatildi ve calisiyor (HTTP 200)."
      exit 0
    fi
    sleep 1
  done
  log_msg "ERROR: Server did not respond within 12s. Last app log:"
  tail -n 15 "$APP_LOG" >> "$LOG_FILE" 2>/dev/null || true
  echo "UYARI: Sunucu 12 saniyede yanit vermedi. Son kayit:" >&2
  tail -n 15 "$APP_LOG" >&2 || true
  exit 1
fi
