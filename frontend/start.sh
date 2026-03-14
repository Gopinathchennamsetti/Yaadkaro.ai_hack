#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

FRONTEND_HOST="${FRONTEND_HOST:-127.0.0.1}"
FRONTEND_PORT="${FRONTEND_PORT:-5174}"

if [[ ! -d node_modules ]]; then
  npm install
fi

exec npm run dev -- --host "$FRONTEND_HOST" --port "$FRONTEND_PORT"
