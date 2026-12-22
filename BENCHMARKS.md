# Pulse performance benchmarks

A local k6 test exercised the authenticated dashboard API against **1,000 monitors and 1,000,000 historical checks**. At 100 virtual users, a benchmark-only MySQL covering index raised throughput from **84.8 to 183.8 requests/s** and lowered p95 response time by **56%**. The application still ships with the baseline schema.

![Baseline and experimental p95 times at 10, 50 and 100 virtual users](benchmarks/latency.svg)

## API results

Each row is a separate 30-second closed-loop run. A virtual user issues one request at a time with no think time. Times are k6 HTTP request durations in milliseconds. [Raw summaries](benchmarks/results.json) · [Load script](benchmarks/api.js)

| Schema | VUs | Requests | Requests/s | Median | p95 | p99 | HTTP failures |
|---|---:|---:|---:|---:|---:|---:|---:|
| Baseline | 10 | 3,271 | 108.9 | 84 | 145 | 244 | 0 |
| Baseline | 50 | 2,183 | 44.7 | 591 | 1,500 | 19,339 | 26 |
| Baseline | 100 | 2,603 | 84.8 | 1,046 | 1,891 | 2,301 | 0 |
| Covering index | 10 | 6,773 | 225.6 | 40 | 68 | 79 | 0 |
| Covering index | 50 | 5,807 | 192.2 | 234 | 448 | 534 | 0 |
| Covering index | 100 | 5,561 | 183.8 | 481 | 827 | 969 | 0 |

The baseline failed its zero-error threshold at 50 VUs. API logs recorded 26 Prisma request errors. The precise cause remains unconfirmed. Requests still in flight extended that run to about 49 seconds. The 100-VU run passed, so the data does not establish a stable failure threshold. All **18,141** experimental requests passed both HTTP and content checks.

### Workload and environment

- Docker Desktop on Windows with 16 logical CPUs and 7.6 GiB available to Docker. Node 22.24, MySQL 8.4.13, BullMQ 6.9, Redis 7 and k6 2.4.
- 100 pre-authenticated accounts, ten paused monitors each and 1,000 one-minute results per monitor. Each VU used its own account. The fixture used synthetic successful results.
- Requests rotated between monitor lists, dashboard summaries and 24-hour analytics. Checks verified account-specific monitor IDs, history lengths and sample counts.
- One pass per combination, baseline first. Runs share the host and database caches. No TLS proxy, external network, login cost, concurrent ingestion or sustained soak. These observations are local comparisons, not production capacity estimates.

## MySQL query plans

The [candidate](benchmarks/candidate.sql) replaces the existing `(mid, ts)` index in the disposable database with `(mid, ts, id, ok, ms)`. Including the additional columns lets MySQL read uptime and latency inputs directly from the index. The change has not been applied to Prisma migrations.

| Single-monitor 24-hour uptime aggregate | Rows scanned | EXPLAIN ANALYZE time |
|---|---:|---:|
| Full table scan, indexes deliberately ignored | 1,000,000 | 416 ms |
| Existing range index | 1,000 | 5.69 ms |
| Covering range index | 1,000 | 0.229 ms |

These are individual query-plan observations. The forced scan is a diagnostic control. Measure index size, write latency and repeated mixed workloads before adopting the wider index.

## Worker and notification tests

The [worker harness](benchmarks/workers.mts) stopped a BullMQ consumer, queued 1,000 jobs, and started a replacement with concurrency five. Each job fetched one path on a local mock HTTP server. All jobs completed in **711 ms** from restart, about **1,406 jobs/s**. The first completion took 41 ms.

| Queue metric | Median | p95 | p99 |
|---|---:|---:|---:|
| Enqueue to start | 401 ms | 719 ms | 753 ms |
| Enqueue to completion | 405 ms | 722 ms | 757 ms |

Queue timings include time waiting for the replacement worker. This measures a synthetic backlog with a graceful stop. The mock jobs skip public DNS, TLS and database writes. Do not describe this number as live monitor throughput or crash recovery.

Separately, the real check processor handled two overdue heartbeats. The first produced no incident. The second committed one incident in **49 ms**. The notification worker recorded SMTP acceptance **1,848 ms** after the alert timestamp, and Mailpit confirmed receipt. This single test advanced the second check manually. Detection in service also depends on the monitor interval, retries and scheduling. External inbox delivery was not measured.

## Container resource samples

Sampled maxima from Docker Stats across partial load windows, with 16 snapshots for the baseline and 18 for the candidate. CPU can exceed 100% across multiple cores. These are neither full-run peaks nor matched per-stage comparisons.

| Container | Baseline CPU | Baseline MiB | Candidate CPU | Candidate MiB |
|---|---:|---:|---:|---:|
| API | 104.69% | 287.6 | 127.51% | 356.0 |
| MySQL | 772.36% | 612.9 | 452.67% | 619.4 |
| Redis | 4.02% | 4.16 | 0.79% | 4.18 |

## Reproduce

With Node 22 and Docker Compose running, execute from the repository root.

```sh
node benchmarks/run.mjs
```

The runner builds local backend and migration images, creates a uniquely named Compose project on an internal network with no published ports, seeds the database, runs both variants, and tests the queue and Mailpit. It removes the test project and volumes on exit. Any failed k6 threshold sets a nonzero exit code while allowing the remaining stages to finish. The suite prints JSON summaries and Docker Stats to the terminal. The checked-in results are a snapshot and are not overwritten.
