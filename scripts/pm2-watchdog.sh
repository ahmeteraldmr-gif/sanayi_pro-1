#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-3000}"
HOSTNAME="${HOSTNAME:-127.0.0.1}"
HEALTH_URL="http://127.0.0.1:${PORT}/sanayipro/api/ping/"
FORCE_RESTART="${FORCE_RESTART:-0}"

for arg in "$@"; do
  case "$arg" in
    --restart|--force|-r|-f) FORCE_RESTART=1 ;;
  esac
done

export HOME="${HOME:-/home/$(id -un)}"
export PM2_HOME="${PM2_HOME:-$HOME/.pm2}"
mkdir -p "$PM2_HOME"

LOG_FILE="$PM2_HOME/sanayipro-watchdog.log"
APP_LOG="$PM2_HOME/sanayipro-app.log"
PID_FILE="$PM2_HOME/sanayipro.pid"
BUILD_ID_FILE="$PM2_HOME/sanayipro.build_id"
CURRENT_BUILD_ID=""
if [ -f "$APP_DIR/.next/BUILD_ID" ]; then
  CURRENT_BUILD_ID="$(cat "$APP_DIR/.next/BUILD_ID" 2>/dev/null || true)"
fi
RUNNING_BUILD_ID=""
if [ -f "$BUILD_ID_FILE" ]; then
  RUNNING_BUILD_ID="$(cat "$BUILD_ID_FILE" 2>/dev/null || true)"
fi

log_msg() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG_FILE"
  if [ -f "$LOG_FILE" ] && [ "$(wc -l < "$LOG_FILE" 2>/dev/null || echo 0)" -gt 200 ]; then
    tail -n 100 "$LOG_FILE" > "${LOG_FILE}.tmp" && mv "${LOG_FILE}.tmp" "$LOG_FILE"
  fi
}

# 1. Check HTTP health ONLY when force restart is not requested AND build ID matches
if [ "$FORCE_RESTART" != "1" ] && [ -n "$CURRENT_BUILD_ID" ] && [ "$CURRENT_BUILD_ID" = "$RUNNING_BUILD_ID" ]; then
  if command -v curl >/dev/null 2>&1; then
    if curl -fsS --max-time 6 --retry 1 --retry-delay 1 "${HEALTH_URL}" >/dev/null 2>&1; then
      exit 0
    fi
  fi
elif [ "$FORCE_RESTART" = "1" ]; then
  log_msg "Force restart requested (--restart). Rebuilding runtime process..."
elif [ -n "$CURRENT_BUILD_ID" ] && [ "$CURRENT_BUILD_ID" != "$RUNNING_BUILD_ID" ]; then
  log_msg "Detected new .next BUILD_ID ($CURRENT_BUILD_ID != ${RUNNING_BUILD_ID:-none}). Restarting server..."
fi

# 2. Pick the highest installed Node.js version >= 20 (avoid lexicographic glob trap like alt-nodejs9 > alt-nodejs22)
BEST_NODE=""
BEST_MAJOR=0

check_node_candidate() {
  local cand="$1"
  if [ ! -x "$cand" ]; then
    return
  fi
  local major
  major="$("$cand" -p "parseInt((process.versions.node || '0').split('.')[0], 10)" 2>/dev/null || echo 0)"
  case "$major" in
    ''|*[!0-9]*) major=0 ;;
  esac
  if [ "$major" -gt "$BEST_MAJOR" ]; then
    BEST_MAJOR="$major"
    BEST_NODE="$cand"
  fi
}

if command -v node >/dev/null 2>&1; then
  check_node_candidate "$(command -v node)"
fi

for cand in \
  /opt/alt/alt-nodejs*/root/usr/bin/node \
  /opt/cpanel/ea-nodejs*/bin/node \
  "$HOME"/nodevenv/*/bin/node \
  "$HOME"/nodevenv/*/*/bin/node \
  "$HOME"/.nvm/versions/node/*/bin/node \
  /usr/local/bin/node \
  /usr/bin/node
do
  check_node_candidate "$cand"
done

if [ -z "$BEST_NODE" ] || [ "$BEST_MAJOR" -lt 20 ]; then
  log_msg "ERROR: Suitable Node.js (>=20) not found. Best found: ${BEST_NODE:-none} (v${BEST_MAJOR})."
  echo "SanayiPro: Node.js >= 20 bulunamadi (bulunan: ${BEST_NODE:-yok} v${BEST_MAJOR})." >&2
  exit 1
fi

export PATH="$(dirname "$BEST_NODE"):$PATH"
NODE_BIN="$BEST_NODE"

cd "$APP_DIR"

if [ ! -f "$APP_DIR/.next/BUILD_ID" ]; then
  log_msg "ERROR: .next production build missing. Run npm run build first."
  echo "SanayiPro: .next/BUILD_ID eksik! Once 'npm run build' calistirin." >&2
  exit 1
fi

# 3. Clean up any previous process from PID file or stray server.js bound to this app
if [ -f "$PID_FILE" ]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    kill "$OLD_PID" 2>/dev/null || true
    sleep 1
    kill -9 "$OLD_PID" 2>/dev/null || true
  fi
  rm -f "$PID_FILE"
fi

if command -v pkill >/dev/null 2>&1; then
  pkill -f "$APP_DIR/server.js" 2>/dev/null || true
  sleep 1
fi

# 4. Prefer locally installed PM2 if present (never run `npx pm2`)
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
      if [ -n "$CURRENT_BUILD_ID" ]; then
        echo "$CURRENT_BUILD_ID" > "$BUILD_ID_FILE"
      fi
      log_msg "SanayiPro is UP and healthy (${HEALTH_URL}) using $($NODE_BIN -v) (build $CURRENT_BUILD_ID)."
      echo "SanayiPro basariyla baslatildi ve calisiyor (HTTP 200, Node $($NODE_BIN -v))."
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

if [ -n "$CURRENT_BUILD_ID" ]; then
  echo "$CURRENT_BUILD_ID" > "$BUILD_ID_FILE"
fi
