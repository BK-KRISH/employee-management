#!/usr/bin/env bash
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/backend"
FRONTEND_DIR="$SCRIPT_DIR/frontend"

BACKEND_PORT=8000
FRONTEND_PORT=5173

BACKEND_PID=""
FRONTEND_PID=""
CLEANED_UP=0

check_port_free() {
  local port="$1"
  local label="$2"
  if command -v lsof >/dev/null 2>&1; then
    local existing
    existing="$(lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)"
    if [[ -n "$existing" ]]; then
      echo "Error: Port $port ($label) is already in use:" >&2
      echo "$existing" >&2
      echo "Stop the existing process on port $port and try again." >&2
      return 1
    fi
  fi
  return 0
}

kill_process_tree() {
  local pid="$1"
  if [[ -z "$pid" ]]; then
    return 0
  fi

  local children
  children="$(pgrep -P "$pid" 2>/dev/null || true)"
  for child in $children; do
    kill_process_tree "$child"
  done

  if kill -0 "$pid" 2>/dev/null; then
    kill -TERM "$pid" 2>/dev/null || true
  fi
}

cleanup() {
  if [[ "$CLEANED_UP" -eq 1 ]]; then
    return 0
  fi
  CLEANED_UP=1

  echo ""
  echo "Stopping ATS Portal servers..."
  kill_process_tree "$FRONTEND_PID"
  kill_process_tree "$BACKEND_PID"

  sleep 0.5
  for pid in "$FRONTEND_PID" "$BACKEND_PID"; do
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill -KILL "$pid" 2>/dev/null || true
    fi
  done

  wait 2>/dev/null || true
  echo "All servers stopped."
}

trap cleanup INT TERM EXIT

# 1. Verify prerequisites
if [[ ! -d "$BACKEND_DIR/.venv" ]] || [[ ! -x "$BACKEND_DIR/.venv/bin/uvicorn" ]]; then
  echo "Error: backend/.venv (with uvicorn) not found at $BACKEND_DIR/.venv" >&2
  exit 1
fi

if [[ ! -d "$FRONTEND_DIR/node_modules" ]]; then
  echo "Error: frontend/node_modules not found at $FRONTEND_DIR/node_modules" >&2
  exit 1
fi

# 2. Check ports are free
check_port_free "$BACKEND_PORT" "FastAPI Backend" || exit 1
check_port_free "$FRONTEND_PORT" "Vite Frontend" || exit 1

echo "============================================================"
echo " Starting ATS Employee & Project Management Portal"
echo "------------------------------------------------------------"
echo " Frontend : http://localhost:${FRONTEND_PORT}"
echo " Backend  : http://localhost:${BACKEND_PORT}"
echo " API Docs : http://localhost:${BACKEND_PORT}/docs"
echo "------------------------------------------------------------"
echo " Press Ctrl+C to stop both servers."
echo "============================================================"

# 3. Start FastAPI Backend
(
  cd "$BACKEND_DIR" && exec .venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port "$BACKEND_PORT"
) > >(awk '{print "[backend]  " $0; fflush()}') 2>&1 &
BACKEND_PID=$!

# 4. Start Vite Frontend
(
  cd "$FRONTEND_DIR" && exec npm run dev -- --host localhost --port "$FRONTEND_PORT"
) > >(awk '{print "[frontend] " $0; fflush()}') 2>&1 &
FRONTEND_PID=$!

# 5. Monitor both processes; exit if either terminates unexpectedly
while kill -0 "$BACKEND_PID" 2>/dev/null && kill -0 "$FRONTEND_PID" 2>/dev/null; do
  sleep 1
done

exit 0
