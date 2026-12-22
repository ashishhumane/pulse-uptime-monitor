#!/usr/bin/env bash
set -euo pipefail
cd /opt/pulse
export IMAGE_PREFIX="$1" IMAGE_TAG="$2"
file="compose-$IMAGE_TAG.yaml"
stack() { docker compose -p pulse-production --env-file .env.production -f "$file" "$@"; }
stack config -q
stack pull mysql redis api migrate web
stack up -d --no-build --pull never --wait --wait-timeout 420
for attempt in {1..15}; do
  if stack exec -T api node -e '
const http = require("node:http");
http.get("http://127.0.0.1:3100/api/health/workers", { headers: { host:new URL(process.env.PUBLIC_ORIGIN).host } }, res => process.exit(res.statusCode===200?0:1));
'; then break; fi
  if [ "$attempt" -eq 15 ]; then echo 'Workers unavailable' >&2; exit 1; fi
  sleep 2
done
printf 'IMAGE_PREFIX=%s\nIMAGE_TAG=%s\n' "$IMAGE_PREFIX" "$IMAGE_TAG" > active-release.env
echo "Active release $IMAGE_TAG"
