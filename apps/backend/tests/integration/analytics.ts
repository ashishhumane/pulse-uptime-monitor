import { prisma } from "../../src/database/prisma.ts";
import { cleanup } from "../fixtures.ts";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";

const token = randomBytes(32).toString("hex"),
  now = Date.now(),
  day = 86400000;
const email = token + "@example.test";
const { id: uid } = await prisma.user.create({ data: { email } });
try {
  await prisma.session.create({
    data: {
      uid,
      token: createHash("sha256").update(token).digest("hex"),
      expires: Date.now() + 90000,
    },
  });
  const m = await prisma.monitor.create({
    data: {
      ownerId: uid,
      url: "https://example.com/",
      period: 60,
      paused: true,
      due: now,
    },
  });
  for (const [age, ok, ms] of [
    [0.1, 1, 200],
    [0.2, 0, 500],
    [2, 1, 400],
    [9, 1, 600],
    [31, 1, 800],
  ]) {
    await prisma.probe.create({
      data: {
        mid: m.id,
        ts: now - age * day,
        ok: !!ok,
        ms,
        detail: ok ? "HTTP 200" : "HTTP 500",
      },
    });
  }
  await prisma.incident.create({
    data: { mid: m.id, opened: now - day * 2, closed: now - day / 2 },
  });
  for (const [days, count, mean] of [
    [1, 2, 200],
    [7, 3, 300],
    [30, 4, 400],
  ]) {
    const r = await fetch(
      "http://127.0.0.1:3100/api/monitors/" + m.id + "/analytics?days=" + days,
      { headers: { cookie: "pulse=" + token } },
    );
    assert.equal(r.status, 200);
    const data = await r.json();
    assert.equal(data.history.length, count);
    assert.equal(Number(data.stats.mean), mean);
    assert(
      Math.abs(Number(data.stats.uptime) - (100 * (count - 1)) / count) < 0.001,
    );
    assert.equal(
      data.downtime,
      days === 1 ? now - day / 2 - data.since : 1.5 * day,
    );
    assert.equal(data.chart.length, days === 1 ? 2 : count - 1);
    assert.equal(Number(data.chart.at(-1).latency), 200);
  }
  await prisma.probe.createMany({
    data: Array.from({ length: 52 }, (_, i) => ({
      mid: m.id,
      ts: now - i * 1000,
      ok: true,
      ms: i,
    })),
  });
  const dashboard = await fetch("http://127.0.0.1:3100/api/monitors", {
    headers: { cookie: "pulse=" + token },
  });
  assert.equal(dashboard.status, 200);
  const rows = await dashboard.json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, m.id);
  assert.deepEqual(
    rows[0].history.map((probe: { ms: number }) => probe.ms),
    Array.from({ length: 48 }, (_, i) => i),
  );
  console.log(
    "All analytics ranges, sample counts, latency, uptime and clipped downtime passed",
  );
} finally {
  await cleanup(email);
  await prisma.$disconnect();
}
