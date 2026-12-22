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

Manual runs on the default branch support three choices.

- **check** runs verification only.
- **publish** uploads the tested images to GHCR with a unique tag for each run. Allow the repository workflow to write packages. The image prefix and tag are recorded in the workflow summary.
- **deploy** publishes and deploys to the GitHub environment named `production`. Configure required reviewers and restrict that environment to your protected default branch. Set environment secrets `DEPLOY_TARGET` (user@host), `DEPLOY_KEY` (SSH private key) and `DEPLOY_KNOWN_HOSTS` (independently verified SSH host key entry). SSH uses port 22. No host credentials belong in the repository.

For automated deployment, provision `/opt/pulse` on the host, writable by the deploy user, with `.env.production` and `deploy/tls/` as above. Install Bash and Docker Compose and give the deploy user access to Docker. For private images, sign the host into GHCR with a read-only package credential. The release job copies the versioned Compose file and runs `deploy/release.sh` over SSH. The script loads secrets on the host, pulls the selected images, runs migrations, waits for services and checks worker health. It writes `active-release.env` only on success.

## Recovery

This is a single-host deployment and can interrupt service. A failed release can leave some new containers running. Check Compose status and migration logs before retrying. Keep the last good tag and its versioned Compose file. If the migrated schema remains compatible, rerun the release script with the previous prefix and tag. If incompatible, restore from a verified backup as part of a coordinated database recovery. The script does not automatically reverse database migrations.

