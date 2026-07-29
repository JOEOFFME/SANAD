#!/usr/bin/env bash

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

command -v gnome-terminal >/dev/null 2>&1 || {
  printf 'gnome-terminal is required. Use scripts/run_all.sh otherwise.\n' >&2
  exit 1
}

gnome-terminal \
  --tab --title="SANAD Backend" -- bash -lc "cd '$ROOT_DIR'; venv/bin/python -m scripts.migrate; venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000; exec bash" \
  --tab --title="SANAD Frontend" -- bash -lc "cd '$ROOT_DIR/frontend'; npm run dev; exec bash" \
  --tab --title="SANAD MQTT" -- bash -lc "cd '$ROOT_DIR'; venv/bin/python -m data.mqtt.machine2_subscriber; exec bash"
