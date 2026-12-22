# Testing Pulse

[Back to Pulse](../README.md)

## Integration tests

Use an isolated local instance with Mailpit configured in both the server and test environments. Set CHECK_REGIONS=local,test on the server for the two-worker test. Keep billing disabled for the feature and browser tests. Network tests use example.com.

| Command from the repository root | Coverage |
| --- | --- |
| npm run test:a11y -w frontend | Chrome accessibility checks against the built frontend with sample data |
| npm test | Offline unit tests |
| npm run test:production -w backend | Shared limits, heartbeat expiry and concurrent retries on isolated MySQL and Redis with Mailpit configured and workers stopped |
| npm run test:smoke -w backend | Passwords, OTP, account isolation and alerts |
| npm run test:analytics -w backend | Metrics and time windows |
| npm run test:engine -w backend | Heartbeats, scheduling and a second local worker |
| npm run test:features -w backend | Incidents, publication, subscriptions, reports and disabled billing |
| npm run test:browser -w backend | End-to-end Chrome flows |

## Security and load regression checks

Run `npm test` for offline coverage including response headers, cookie flags and the required write-request header. The production API sends HSTS. The frontend hosting layer needs its own header configuration. Use the Mailpit smoke suite to exercise the real authentication and email flows.

### Reproduce the local read benchmark

Use an isolated Compose project with free local ports and the repository's development secrets. Leave the API and workers stopped. Run these PowerShell commands in a fresh terminal from the repository root.

```powershell
$env:NODE_ENV = "test"
$env:LOG_LEVEL = "warn"
$env:MYSQL_HOST = "127.0.0.1"
$env:MYSQL_PORT = "3307"
$env:REDIS_HOST = "127.0.0.1"
$env:REDIS_PORT = "6380"
$env:SMTP_HOST = "127.0.0.1"
$env:SMTP_PORT = "1025"
docker compose -p pulse-benchmark --profile test up -d --wait
npm run db:deploy -w backend
npm run test:load -w backend
docker compose -p pulse-benchmark --profile test down
```

The harness starts Express on an ephemeral loopback port and generates ten accounts, five paused monitors per account and 288 probes per monitor. It cleans up those accounts after each run. Each of four stages sends 120 authenticated requests split evenly between monitor lists, summaries and 24-hour monitor analytics. The test checks response status, private caching policy, monitor ownership and sample counts. It stops after a stage with any errors. Each request has a five-second timeout.

### Local baseline

Three runs completed with zero errors across 1,440 measured requests plus 90 warmups. Each row shows the range of results across the three runs.

| Concurrent requests | Requests/s | Median ms | p95 ms | p99 ms |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 27.9–31.5 | 31–34 | 54–58 | 56–76 |
| 5 | 131.7–149.4 | 32–34 | 43–60 | 47–81 |
| 10 | 151.2–176.1 | 53–60 | 74–98 | 76–104 |
| 20 | 154.8–181.2 | 91–118 | 151–189 | 155–195 |

Individual analytics had the highest p95 at concurrency 20 in each run (154–195 ms). Profile those aggregation queries first if latency becomes a concern. The benchmark shares one Node process between the driver and API, with MySQL and Redis in local Docker. Results exclude TLS, reverse proxy, worker activity and sustained production traffic.
