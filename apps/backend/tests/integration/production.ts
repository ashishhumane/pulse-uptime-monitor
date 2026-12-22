import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { redis, runtimeRedis } from "../../src/runtime/redis.ts";
import { limitStore } from "../../src/middleware/throttle.ts";
import { workerHealth, heartbeat } from "../../src/runtime/workers.ts";
import { prisma } from "../../src/database/prisma.ts";
import {
  deferFailedCheck,
  failedJobs,
  retryFailure,
} from "../../src/engine/failed-jobs.ts";
import { cleanup } from "../fixtures.ts";
assert.equal(process.env.SMTP_HOST, "127.0.0.1");
assert.notEqual(process.env.NODE_ENV, "production");
const key = randomUUID(),
  email = key + "@example.test";
const second = runtimeRedis();
const servers = [redis, second].map((client) => {
  const app = express();
  app.get(
    "/",
    rateLimit({ limit: 2, windowMs: 60000, store: limitStore(key, client) }),
    (_, res) => res.sendStatus(204),
  );
  return app.listen(0, "127.0.0.1");
});
let checkId: string | null = null;
try {
  const urls = await Promise.all(
    servers.map(async (server) => {
      if (!server.listening) await once(server, "listening");
      const addr = server.address();
      assert(addr && typeof addr !== "string");
      return "http://127.0.0.1:" + addr.port;
    }),
  );
  for (const [index, status] of [
    [0, 204],
    [1, 204],
    [0, 429],
    [1, 429],
  ]) {
    const response = await fetch(urls[index]);
    assert.equal(response.status, status);
    if (status === 429) assert(response.headers.get("retry-after"));
    await response.text();
  }
  assert.deepEqual((await workerHealth([key])).missing, [key]);
  await heartbeat(key, second);
  assert((await workerHealth([key])).ready);
  const ttl = await redis.ttl("pulse:workers:" + key);
  assert(ttl > 0 && ttl <= 30);
  await redis.pexpire("pulse:workers:" + key, 25);
  await sleep(60);
  assert(!(await workerHealth([key])).ready);
  const user = await prisma.user.create({ data: { email } });
  const due = Date.now();
  const m = await prisma.monitor.create({
    data: { ownerId: user.id, url: "https://example.test/", period: 60, due },
  });
  checkId = await deferFailedCheck(m.id, due);
  assert(checkId);
  assert.equal(await deferFailedCheck(m.id, due), null);
  const data = { mid: m.id, ts: due, attempts: 5, next_try: 0 };
  const alert = await prisma.alert.create({ data });
  const mail = await prisma.mailJob.create({ data });
  const sent = await prisma.alert.create({ data: { ...data, sent: due } });
  const active = await prisma.alert.create({
    data: { ...data, next_try: due + 60000 },
  });
  assert.equal(await retryFailure("alert", String(active.id)), false);
  assert.equal(await retryFailure("alert", String(sent.id)), false);
  assert(
    (await failedJobs()).recentCheckFailures.some((c) => c.id === checkId),
  );
  for (const [type, id] of [
    ["check", checkId],
    ["alert", String(alert.id)],
    ["subscriber", String(mail.id)],
  ]) {
    const results = await Promise.all([
      retryFailure(type, id),
      retryFailure(type, id),
    ]);
    assert.equal(results.filter(Boolean).length, 1);
  }
  console.log(
    "Shared limits, expiring worker health and atomic job retries passed",
  );
} finally {
  servers.forEach((s) => s.close());
  if (checkId) await redis.xdel("pulse:failed:checks", checkId);
  await redis.del("pulse:limits:" + key + ":127.0.0.1", "pulse:workers:" + key);
  redis.disconnect();
  second.disconnect();
  await cleanup(email);
  await prisma.$disconnect();
}
