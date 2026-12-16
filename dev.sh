#!/usr/bin/env bash
# Start the API (port 8000) and the web app (port 5173) together. Ctrl-C stops both.
set -euo pipefail
cd "$(dirname "$0")"
(cd backend && uv run uvicorn app.main:app --reload --port 8000) &
API=$!
(cd frontend && npm run dev) &
WEB=$!
trap 'kill $API $WEB 2>/dev/null' INT TERM EXIT
wait
