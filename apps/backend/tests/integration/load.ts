import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { mysqlSettings } from "../../src/config/mysql.ts";
import { connection } from "../../src/config/environment.ts";
import { cleanup } from "../fixtures.ts";
import { prisma } from "../../src/database/prisma.ts";

assert.equal(process.env.NODE_ENV, "test");
assert.equal(mysqlSettings.host, "127.0.0.1");
assert.equal(connection.host, "127.0.0.1");
assert.equal(process.env.SMTP_HOST, "127.0.0.1");
assert.equal(process.env.SMTP_PORT, "1025");
const { app } = await import("../../src/app.ts");
const { redis } = await import("../../src/runtime/redis.ts");
const server = app.listen(0, "127.0.0.1");
const accounts: { email: string; cookie: string; ids: number[] }[] = [];
const emails: string[] = [];
const routes = ["monitors", "summary", "analytics"] as const;
type Sample = { route: (typeof routes)[number]; ms: number; ok: boolean };
function stats(rows: Sample[]) {
  const sorted = rows.map((r) => r.ms).sort((a, b) => a - b);
  const percentile = (p: number) =>
    Math.round(sorted[Math.ceil(p * sorted.length) - 1]);
  return {
    requests: rows.length,
    errors: rows.filter((r) => !r.ok).length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
  };
}
try {
  await once(server, "listening");
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const base = "http://127.0.0.1:" + addr.port + "/api/";
  assert.equal((await fetch(base + "ready")).status, 200);
  const now = Date.now();
  for (let i = 0; i < 10; i++) {
    const email = randomUUID() + "@example.test",
      token = randomBytes(32).toString("hex");
    const user = await prisma.user.create({ data: { email } });
    emails.push(email);
    await prisma.session.create({
      data: {
        uid: user.id,
        token: createHash("sha256").update(token).digest("hex"),
        expires: now + 600000,
      },
    });
    await prisma.monitor.createMany({
      data: Array.from({ length: 5 }, (_, index) => ({
        ownerId: user.id,
        url: "https://example.test/" + index,
        paused: true,
        period: 300,
        due: now,
        status: "Up",
      })),
    });
    const ids = (
      await prisma.monitor.findMany({
        where: { ownerId: user.id },
        select: { id: true },
      })
    ).map((m) => m.id);
    await prisma.probe.createMany({
      data: ids.flatMap((mid) =>
        Array.from({ length: 288 }, (_, n) => ({
          mid,
          ok: true,
          ts: now - n * 300000,
          ms: 100 + (n % 20),
          detail: "HTTP 200",
        })),
      ),
    });
    accounts.push({ email, cookie: "pulse=" + token, ids });
  }
  async function measure(index: number): Promise<Sample> {
    const route = routes[index % 3];
    const account = accounts[index % accounts.length];
    const id = account.ids[Math.floor(index / 10) % 5];
    const path =
      route === "analytics" ? "monitors/" + id + "/analytics?days=1" : route;
    const start = performance.now();
    try {
      const res = await fetch(base + path, {
        headers: { cookie: account.cookie },
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("cache-control"), "no-store");
      const body = await res.json();
      if (route === "monitors") {
        assert.equal(body.length, 5);
        for (const row of body) {
          assert(account.ids.includes(row.id));
          assert.equal(row.history.length, 48);
        }
      } else if (route === "analytics") {
        assert.equal(body.monitor.id, id);
        assert.equal(body.history.length, 20);
        assert.equal(Number(body.stats.total), 288);
      } else {
        assert.equal(
          body.trend.reduce(
            (sum: number, row: { total: number }) => sum + Number(row.total),
            0,
          ),
          1440,
        );
      }
      return { route, ms: performance.now() - start, ok: true };
    } catch {
      return { route, ms: performance.now() - start, ok: false };
    }
  }
  for (let i = 0; i < 30; i++)
    assert((await measure(i)).ok, "Warmup failed for " + routes[i % 3]);
  for (const concurrency of [1, 5, 10, 20]) {
    const samples: Sample[] = [];
    let cursor = 0;
    const start = performance.now();
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (cursor < 120) samples.push(await measure(cursor++));
      }),
    );
    const elapsed = performance.now() - start;
    const overall = stats(samples);
    console.log(
      JSON.stringify({
        concurrency,
        requestsPerSecond: +((samples.length * 1000) / elapsed).toFixed(1),
        ...overall,
        byRoute: Object.fromEntries(
          routes.map((route) => [
            route,
            stats(samples.filter((r) => r.route === route)),
          ]),
        ),
      }),
    );
    assert.equal(overall.errors, 0);
  }
} finally {
  server.close();
  redis.disconnect();
  try {
    for (const email of emails) await cleanup(email);
  } finally {
    await prisma.$disconnect();
  }
}
