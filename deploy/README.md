# Pulse production deployment

The production Compose project is separate from development. It creates new MySQL and Redis volumes named for the project. It does not import developer data. Use a single Linux x86-64 host with Docker Compose v2.24 or newer, a DNS name and free ports 80 and 443. This stack runs one monitor region (local). Only Nginx publishes host ports.

## Prepare the host

1. Point a DNS name at the host. Obtain a certificate from your certificate provider. Place the full chain in `deploy/tls/fullchain.pem` and its key in `deploy/tls/privkey.pem`. Use actual files or a mount containing all symlink targets. Keep the private key readable only by the appropriate administrator. TLS issuance and renewal are external to this stack.
2. Copy `.env.production.example` to `.env.production`. Restrict read access to the deploy user. Set DOMAIN to the bare DNS name, without protocol, port or path. Use independent random values for the MySQL root password, MySQL app password, Redis password and OTP secret. Generate each separately with `openssl rand -hex 32`. Use dedicated production SMTP credentials and a verified sender address.
3. If enabling Google login, set both Google settings and register `https://YOUR_DOMAIN/api/auth/google/callback` as a redirect URI. Replace any previously shared credentials before deploying.
4. Keep the API, Redis and MySQL ports private. The API trusts exactly one hop because Nginx replaces forwarded headers. This configuration assumes Nginx receives traffic directly. Review client IP handling before adding another proxy or CDN. Compose passes credentials via environment variables, so restrict Docker access to trusted operators.

## Build from source

Run from the repository root. The explicit build step creates the backend image shared by the API and both workers.

```sh
stack() { docker compose --env-file .env.production -f compose.production.yaml "$@"; }
stack config -q
stack pull mysql redis
stack build api migrate web
stack up -d --no-build --pull never --wait --wait-timeout 420
stack ps -a
```

The migration service should exit with status 0 before the API and workers start. After startup, check the public URL and both health endpoints.

```sh
curl -fsS https://YOUR_DOMAIN/api/ready
curl -fsS https://YOUR_DOMAIN/api/health/workers
```

Use `stack logs --tail 100 migrate api monitor notifications` for troubleshooting. Keep logs private. After replacing TLS files, run `stack exec web nginx -t && stack exec web nginx -s reload`. To stop without deleting data, run `stack down`. Avoid changing the project name on an existing installation. Back up and test restoration of MySQL before upgrades. Changing MySQL password variables alone does not update existing database users.

## GitHub Actions

The workflow runs tests on pull requests and pushes to main or master. It builds images, applies migrations to an isolated database, creates a one-day self-signed localhost certificate, tests routing and health, and removes its temporary volumes. CI uses synthetic configuration and does not send mail. Local reproduction of the container smoke test uses the same commands in `.github/workflows/release.yml` and requires unused ports 80 and 443.

Pushes to the default branch publish the verified backend, migration and web images to GHCR. Pull requests only verify. Manual runs support check, publish and deploy. The optional manual SSH deploy path uses /opt/pulse and the production environment secrets DEPLOY_TARGET, DEPLOY_KEY and DEPLOY_KNOWN_HOSTS. Do not mix it with the timer on the same host.

## EC2 automatic deployment

The updater is specific to the public ashishhumane/pulse-uptime-monitor repository and its main branch. Protect main and restrict package writes to trusted publishers. Code merged there can control the production host. The Ubuntu user needs passwordless sudo for Docker. Keep the checkout in ~/pulse with the original local images, production environment and TLS directory. Take and verify a database backup before enabling updates.

For private GHCR images, run `sudo docker login ghcr.io -u YOUR_GITHUB_USERNAME` and enter a classic GitHub token with read:packages only at the password prompt. Docker stores credentials under root. Never put a token in Git. Public packages need no login.

```sh
cd ~/pulse
git pull --ff-only
bash deploy/enable-updates.sh
sudo systemctl status pulse-update.timer
sudo journalctl -u pulse-update.service -n 30 --no-pager
cat .pulse-releases/active
```

Every five minutes EC2 checks the main commit and its successful push workflow. GitHub reports publication, while the EC2 journal reports actual deployment. The updater downloads the exact Compose file, pulls the tested images, runs migrations and checks application health. It leaves the checkout unchanged. To update the updater itself, pull reviewed changes and rerun the installer. Use the active release files for manual Compose commands to avoid accidentally reverting to local images.

```sh
dir=.pulse-releases
tag=$(cat "$dir/active")
sudo docker compose --project-directory "$PWD" --env-file .env.production --env-file "$dir/$tag.env" -f "$dir/$tag.yaml" ps -a
```

## Recovery

Stop polling with `sudo systemctl disable --now pulse-update.timer`. Check the service journal for any in-flight update. Failed pulls leave the existing stack running. Failed startup or health checks trigger an attempt to restore the previous app images without rerunning migrations. The failed tag is blocked from automatic retries. Push a fix or rerun the entire workflow for a fresh tag. The host retains the initial local images and the previous successful release. This single-host deployment can interrupt service. Use backward-compatible migrations. If rollback fails, check database and container logs and restore from a verified backup if needed. No database changes are automatically reversed.
