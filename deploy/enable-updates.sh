#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $PWD =~ ^/home/[a-z0-9_-]+/[a-zA-Z0-9_/-]+$ ]]
test -s .env.production
sudo -n docker compose --env-file .env.production -f compose.production.yaml config -q
sudo -n docker inspect pulse-production-web-1 >/dev/null
sudo tee /etc/systemd/system/pulse-update.service >/dev/null <<UNIT
[Unit]
Description=Deploy verified Pulse main builds
After=docker.service network-online.target
Wants=network-online.target
Requires=docker.service
[Service]
Type=oneshot
User=$(id -un)
WorkingDirectory=$PWD
Environment=GIT_TERMINAL_PROMPT=0
ExecStart=/bin/bash $PWD/deploy/update.sh
TimeoutStartSec=30min
UNIT
sudo tee /etc/systemd/system/pulse-update.timer >/dev/null <<'UNIT'
[Timer]
OnBootSec=2min
OnUnitInactiveSec=5min
[Install]
WantedBy=timers.target
UNIT
sudo systemctl daemon-reload
sudo systemctl start pulse-update.service
sudo systemctl enable --now pulse-update.timer
sudo journalctl -u pulse-update.service -n 10 --no-pager
