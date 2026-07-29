#!/usr/bin/env bash

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT_DIR/.env"
PASSWD_FILE="$ROOT_DIR/mosquitto_conf/passwd"

[[ -f "$ENV_FILE" ]] || {
  printf 'Missing %s. Copy .env.example and configure it first.\n' "$ENV_FILE" >&2
  exit 1
}

MQTT_USERNAME="$(sed -n 's/^MQTT_USERNAME=//p' "$ENV_FILE" | tail -n 1)"
MQTT_PASSWORD="$(sed -n 's/^MQTT_PASSWORD=//p' "$ENV_FILE" | tail -n 1)"
[[ -n "$MQTT_USERNAME" && -n "$MQTT_PASSWORD" ]] || {
  printf 'MQTT_USERNAME and MQTT_PASSWORD are required in .env.\n' >&2
  exit 1
}

if docker info >/dev/null 2>&1; then
  DOCKER=(docker)
else
  sudo -v
  DOCKER=(sudo docker)
fi

"${DOCKER[@]}" run --rm \
  -e MQTT_USERNAME \
  -e MQTT_PASSWORD \
  -v "$ROOT_DIR/mosquitto_conf:/work" \
  eclipse-mosquitto:2 \
  sh -c 'touch /work/passwd && mosquitto_passwd -b /work/passwd "$MQTT_USERNAME" "$MQTT_PASSWORD"'

chmod 644 "$PASSWD_FILE"
printf 'Mosquitto credentials written to %s.\n' "$PASSWD_FILE"
