#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
domain=$(sed -n 's/^DOMAIN=//p' .env.production)
[[ $domain =~ ^[a-z0-9-]+\.duckdns\.org$ ]] || exit 1
tls="$PWD/deploy/tls"
stack() { sudo docker compose --env-file .env.production -f compose.production.yaml "$@"; }
stack config -q
sudo test -s "/etc/letsencrypt/live/$domain/fullchain.pem"
sudo systemctl cat certbot.timer >/dev/null
sudo install -d -m 700 /etc/pulse
read -rsp "DuckDNS token (hidden): " token
echo
[[ $token =~ ^[a-zA-Z0-9-]+$ ]] || exit 1
printf '%s' "$token" | sudo tee /etc/pulse/token.new >/dev/null
unset token
sudo chmod 600 /etc/pulse/token.new
sudo tee /usr/local/sbin/pulse-dns >/dev/null <<'DNS'
#!/bin/bash
set -euo pipefail
result=$(curl -q -4fsS --max-time 25 --retry 2 --get https://www.duckdns.org/update   --data-urlencode "domains=$1" --data-urlencode "token@$2" --data 'ip=')
[[ $result == OK ]] || { echo "DuckDNS rejected update" >&2; exit 1; }
DNS
sudo chmod 755 /usr/local/sbin/pulse-dns
sudo /usr/local/sbin/pulse-dns "${domain%.duckdns.org}" /etc/pulse/token.new
sudo mv /etc/pulse/token.new /etc/pulse/token
sudo tee /etc/systemd/system/pulse-dns.service >/dev/null <<UNIT
[Unit]
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/pulse-dns ${domain%.duckdns.org} /etc/pulse/token
UNIT
sudo tee /etc/systemd/system/pulse-dns.timer >/dev/null <<'UNIT'
[Timer]
OnBootSec=30s
OnUnitActiveSec=5min
AccuracySec=10s
[Install]
WantedBy=timers.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now pulse-dns.timer
sudo systemctl start pulse-dns.service
sudo install -d -m 755 "$tls/acme/.well-known/acme-challenge"
stack build web
stack up -d --no-deps --wait web
sudo certbot reconfigure --cert-name "$domain" --authenticator webroot --webroot-path "$tls/acme" --non-interactive
hook=/etc/letsencrypt/renewal-hooks/deploy/pulse-web
sudo install -d "$(dirname "$hook")"
{
  printf '#!/bin/bash\nset -euo pipefail\ndomain=%q\ntls=%q\n' "$domain" "$tls"
  cat <<'HOOK'
[[ $RENEWED_LINEAGE == "/etc/letsencrypt/live/$domain" ]] || exit 0
web=$(docker ps -q --filter label=com.docker.compose.project=pulse-production --filter label=com.docker.compose.service=web)
[[ -n $web ]]
stage=$(mktemp -d "$tls/.renew.XXXXXX")
trap 'rm -f "$stage/fullchain.pem" "$stage/privkey.pem"; rmdir "$stage"' EXIT
install -m 600 "$RENEWED_LINEAGE/privkey.pem" "$stage/"
install -m 644 "$RENEWED_LINEAGE/fullchain.pem" "$stage/"
mv -f "$stage/privkey.pem" "$stage/fullchain.pem" "$tls/"
docker exec "$web" nginx -t
docker exec "$web" nginx -s reload
HOOK
} | sudo tee "$hook" >/dev/null
sudo chmod 755 "$hook"
sudo env RENEWED_LINEAGE="/etc/letsencrypt/live/$domain" "$hook"
sudo systemctl enable --now certbot.timer
sudo systemctl is-active certbot.timer pulse-dns.timer
curl -fsS "https://$domain/api/ready"
echo
