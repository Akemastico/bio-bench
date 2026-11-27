#!/usr/bin/env bash
set -eu
cd -- "$(dirname -- "$0")"
if [[ ! -x .venv/bin/python || ! -d frontend/node_modules ]]; then
  echo "Instale as dependências conforme o README.md antes de iniciar." >&2
  exit 1
fi
.venv/bin/python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000 &
api_pid=$!
./frontend/node_modules/.bin/vite frontend --host 127.0.0.1 --port 5173 --strictPort &
web_pid=$!
cleanup() {
  kill "$api_pid" "$web_pid" 2>/dev/null || true
  wait "$api_pid" "$web_pid" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
wait -n "$api_pid" "$web_pid"
