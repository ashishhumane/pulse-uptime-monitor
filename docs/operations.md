# Operating Pulse

[Back to Pulse](../README.md)

## Prisma and MySQL

The [schema](../apps/backend/prisma/schema.prisma) maps 15 models onto the existing tables. All processes use [one Prisma client per process](../apps/backend/src/database/prisma.ts) with the MariaDB driver adapter for MySQL. Root npm install and npm ci generate the TypeScript client. Generated files stay out of Git.

The CLI and the application read the same root .env settings via [mysql.ts](../apps/backend/src/config/mysql.ts). The default database and user are both uptime. Use MYSQL_DATABASE and MYSQL_USER to override them for another installation.

| Command from the repository root | Purpose |
| --- | --- |
| npm run db:generate -w backend | Regenerate the client after schema edits. |
| npm run db:validate -w backend | Check the schema. |
| npm run db:status -w backend | Inspect migration history. |
| npm run db:deploy -w backend | Apply committed migrations before starting the API and workers. |
| npm run db:studio -w backend | Inspect local data in Prisma Studio. |

Fresh databases use db:deploy. For another pre-Prisma database, compare its definitions with [the baseline](../apps/backend/prisma/migrations/0_baseline/migration.sql) before marking it applied with prisma migrate resolve --applied 0_baseline from apps/backend. Never mark an empty database as baselined.

For schema changes, create and review a new migration in a disposable development database. Preserve the stored monitors.check_key expression and case-sensitive collations defined in baseline SQL. Prisma represents the key as dbgenerated(). Keep applied migrations immutable. Use the committed migrations to reproduce the schema. Runtime startup no longer runs DDL.

Standard reads, writes and transactions use the generated client. Parameterized Prisma SQL handles aggregate statistics, percentiles, locking reads, atomic toggles and queue queries that use MySQL features.

## Monitoring engine

Configured probe retries wait 1, 2 and 4 seconds, stopping at the first success. An unexpected worker exception triggers up to three BullMQ retries with jittered exponential backoff per job. The scheduler can enqueue an overdue check again after the job is removed. Use a POST target that can safely handle repeated requests.

Each status transition creates at most one immediate status notice per recipient type. A slow recovery includes latency in the recovery notice. Certificate warnings and scheduled escalations are independent.

Owner and subscriber email jobs reserve their database row before sending. Failed sends become eligible again 2, 4, 8 and 16 minutes after the respective claims. Retries reuse the same Message-ID. SMTP can still deliver duplicates if the worker stops after server acceptance and before saving success.

New monitor supports HTTP, TCP, ICMP ping, DNS and heartbeat checks. Monitor only targets you control or have permission to monitor. Use a bare hostname for network checks. ICMP needs a working system ping executable and permission to use it. DNS supports a required answer for A, AAAA, TXT, CNAME, NS and MX (exchange only). Without an expected answer the check requires at least one result.

Use HTTPS POST only on an endpoint safe to call repeatedly. The JSON payload, optional headers and expected values are stored in plain text. Leave secrets out. Use a dotted JSON path such as data.ready and a JSON value such as true. Body matching is bounded at 262144 decoded characters. Slow successes are Degraded and count as available. Two consecutive failures trigger downtime. Check now skips paused monitors and active maintenance, observes a 15-second cooldown and moves the next scheduled check. Recurrence is every 24 hours or seven days from the selected start.

For a heartbeat, generate a token from the monitor actions menu after saving the monitor. Store it securely. Regeneration revokes the old token. POST to /api/heartbeat with headers X-Uptime set to 1 and Authorization set to Bearer followed by a space and the token. The worker evaluates the most recent heartbeat against the interval with five seconds of grace. Heartbeat rows have 0 ms latency. 

CHECK_REGIONS lists worker locations separated by commas. CHECK_REGION identifies this worker. Keep local available for existing monitors. Run npm run worker -w backend for each additional location with its matching environment and private connectivity to shared Redis and MySQL. Do not expose database ports publicly. Each monitor rotates through selected locations on successive checks. A missing worker stalls its assigned checks. Only local is configured by default. RETENTION_DAYS controls raw check cleanup for all monitors, including paused monitors (30–365 days). Each monitor worker deletes up to ten batches of 1,000 expired probes per minute. Apply the index migration before starting the updated workers.

## API health and shutdown

- `GET /api/health` returns 200 when the API responds, even during a database outage.
- `GET /api/ready` returns 200 when MySQL and Redis both respond successfully within two seconds. Otherwise it returns 503 with the result of each check. Worker activity and SMTP delivery are outside this check.
- Use the response header `X-Request-Id` to find a request in the JSON logs. Successful health probes are omitted.

Press Ctrl+C in the dev launcher to request a graceful shutdown. The API drains requests and pending password reset emails. Workers stop polling and wait for active jobs before closing connections. Each backend process has a 150-second shutdown deadline.

Run `npm test` from the repository root for offline tests, including probe timeouts, error responses and polling shutdown.

## Production settings and worker operations

Set NODE_ENV=production and PUBLIC_ORIGIN to the canonical HTTPS origin without a trailing slash. Configure the Google callback at PUBLIC_ORIGIN followed by /api/auth/google/callback. Production startup requires MYSQL_PASSWORD, REDIS_PASSWORD, OTP_SECRET (at least 32 characters), SMTP_HOST and SMTP_FROM. Set both SMTP credentials when using authentication and both Google credentials when enabling OAuth. Port 1025 is reserved for local mail testing.

The development API binds to loopback. Production Compose uses a private API container behind Nginx with TRUST_PROXY=one-hop. Preserve the public Host header when proxying to it. TRUST_PROXY defaults to off. Only set it to loopback when a local reverse proxy overwrites forwarded headers with the actual client address. Give each deployment its own Redis database. Never share a test deployment's Redis with production.

GET /api/health/workers requires a successful scheduler pass from every configured monitor region and from the delivery worker within 30 seconds. It returns 503 with missing worker names when a heartbeat expires. This endpoint covers scheduler activity, not successful SMTP delivery or individual job completion. Keep /api/ready for API dependency checks.

Run the following commands from the repository root with operator access to the configured MySQL and Redis services.

| Command | Effect |
| --- | --- |
| npm run jobs -w backend -- list | List up to 50 recent check failures and 50 eligible failed deliveries of each kind |
| npm run jobs -w backend -- retry check ID | Bring forward a deferred check using its Redis stream ID |
| npm run jobs -w backend -- retry alert ID | Requeue an exhausted unsent monitor email |
| npm run jobs -w backend -- retry subscriber ID | Requeue an exhausted subscriber email |

A check that exhausts four worker attempts is deferred for 60 seconds. Redis retains the latest 1,000 check failures. The history includes recovered monitors. Retrying a stale or paused check has no effect. Normal endpoint downtime follows the configured probe policy. Email retries require an expired claim and five attempts. Check the SMTP provider before retrying uncertain deliveries because mail acceptance can precede a worker crash. Retrying starts a fresh attempt cycle.
