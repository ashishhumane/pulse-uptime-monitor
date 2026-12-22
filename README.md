# Pulse

Self-hosted uptime monitoring for websites, APIs, and scheduled jobs. Pulse checks your services, emails you when they go down, and keeps a public status page updated as they recover.

[Quick start](#quick-start) · [How it works](#how-it-works) · [Testing](docs/testing.md) · [Benchmarks](BENCHMARKS.md) · [Deployment](deploy/README.md)

![Pulse dashboard showing response times, recent incidents, and monitor history using sample data](preview/dashboard.png)

[Dark mode](preview/dark.png) · [Mobile dashboard](preview/mobile.png) · [Monitor analytics](preview/analytics.png) · [Public status page](preview/public.png)

## What you can monitor

| Monitor | What it checks |
| --- | --- |
| HTTP / HTTPS | Response status, latency, content, and TLS certificate expiry |
| TCP | Whether a service accepts connections on a port |
| DNS | Whether a record resolves and matches an expected answer |
| Ping | Whether a host responds to an ICMP echo |
| Heartbeat | Whether a scheduled job checks in on time |

Pulse opens an automatic incident after **two consecutive failed checks** and resolves it on the next successful check. You can schedule maintenance, add incident notes, and publish selected services under public labels. Email is the only active notification channel.

## Quick start

Use **Node.js 22.13+**, npm, and Docker with the Compose plugin. Run the commands from the repository root. Docker runs MySQL, Redis, and a local email inbox. Node runs the frontend, API, and workers.

### 1. Configure your local environment

On a fresh checkout, copy [.env.example](.env.example) to `.env`. Keep your existing file if you already have one.

```sh
cp .env.example .env
```

Run this command once to generate three independent secrets. Copy the printed lines into `.env`, replacing the matching blank entries.

```sh
node -e "for (const k of ['MYSQL_PASSWORD','REDIS_PASSWORD','OTP_SECRET']) console.log(k+'='+require('node:crypto').randomBytes(32).toString('hex'))"
```

For local development, use Mailpit to catch verification codes and alerts without sending real emails. Set these values in `.env` and leave the Google OAuth fields blank.

```dotenv
SMTP_HOST=127.0.0.1
SMTP_PORT=1025
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=verify@pulse.test
```

Keep `.env` private. MySQL uses the password from its first startup, so keep that password with the database volume.

### 2. Start Pulse

```sh
npm ci
docker compose --profile test up -d --wait
npm run db:deploy -w backend
npm run dev
```

| Local service | Address |
| --- | --- |
| Pulse | [127.0.0.1:5173](http://127.0.0.1:5173) |
| Mailpit inbox | [127.0.0.1:8025](http://127.0.0.1:8025) |
| API and database readiness | [127.0.0.1:3100/api/ready](http://127.0.0.1:3100/api/ready) |
| Worker health | [127.0.0.1:3100/api/health/workers](http://127.0.0.1:3100/api/health/workers) |

### 3. Create your first monitor

1. Open [registration](http://127.0.0.1:5173/register) and enter an email address and password.
2. Open [Mailpit](http://127.0.0.1:8025) and enter the six-digit verification code in Pulse.
3. Select **New monitor**, choose **HTTP**, and enter a public URL you control.
4. Enable **Email alerts** and select **Create monitor**. Open the monitor by name to see its check history.
5. Open **Notifications** and select **Send test email** to verify delivery in Mailpit.

To shut down, press **Ctrl+C** in the development terminal, then stop the containers without deleting their data.

```sh
docker compose --profile test stop
```

## How it works

```mermaid
flowchart LR
    UI[React dashboard] --> API[Express API]
    API --> DB[(MySQL)]
    API --> R[(Redis)]
    M[Monitor worker] <--> R
    M --> S[Monitored services]
    M --> DB
    N[Notification worker] <--> R
    DB --> N
    N --> E[SMTP]
```

MySQL stores monitor settings, check results, incidents, and pending emails. BullMQ uses Redis to coordinate background work. The monitor worker schedules checks and records results. The notification worker sends alerts and scheduled reports. Both workers run independently of the dashboard.

| Directory | Contents |
| --- | --- |
| [apps/frontend](apps/frontend) | React, TypeScript, Vite, shadcn/ui, and Recharts |
| [apps/backend](apps/backend) | Express API, Prisma schema and migrations, BullMQ workers, and tests |
| [packages/shared](packages/shared) | Monitor validation and status rules shared by the frontend and backend |
| [deploy](deploy) | Nginx configuration, HTTPS checks, and release scripts |

## Development

| Command | Purpose |
| --- | --- |
| `npm test` | Run offline backend unit tests |
| `npm run build` | Type-check the monorepo and build the frontend |
| `npm run test:a11y -w frontend` | Check the built frontend in Chrome using sample data |
| `npm run db:status -w backend` | Check which migrations have been applied |
| `npm run db:studio -w backend` | Inspect local data in Prisma Studio |

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| No verification email | Check Mailpit, confirm the SMTP settings above, and restart `npm run dev` after editing `.env`. |
| API readiness returns 503 | Run `docker compose --profile test ps`. Check MySQL and Redis credentials, then apply pending migrations. |
| Checks or emails stop | Open the worker health endpoint. Each configured region needs a running monitor worker. |
| Google sign-in is unavailable | Configure both Google credentials and register `http://127.0.0.1:5173/api/auth/google/callback` as the local redirect URI. |

## Documentation

- [Using Pulse](docs/features.md) covers authentication, alerts, analytics, public pages, and reports.
- [Operations](docs/operations.md) covers Prisma, worker regions, retention, retries, and failed jobs.
- [Testing](docs/testing.md) covers integration tests, browser checks, and local load measurements.
- [Production deployment](deploy/README.md) covers Docker Compose, HTTPS, GitHub Actions, and recovery. Start with [.env.production.example](.env.production.example) and use separate production credentials.

