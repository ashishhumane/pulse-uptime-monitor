import { createServer } from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { Queue, Worker } from "bullmq";
import { prisma } from "../apps/backend/src/database/prisma.ts";
import { connection } from "../apps/backend/src/config/environment.ts";
import { processCheck } from "../apps/backend/src/engine/process-check.ts";
assert.equal(process.env.NODE_ENV, "test");
assert.equal(process.env.MYSQL_HOST, "mysql");
assert.equal(process.env.SMTP_HOST, "mail");
assert.equal(connection.host, "redis");
const http = createServer((req, res) => {
  res.end("ok");
}).listen(0, "127.0.0.1");
await once(http, "listening");
const address = http.address();
assert(address && typeof address !== "string");
const name = "fixture-" + Date.now(),
  queue = new Queue(name, { connection });
const waits: number[] = [],
  times: number[] = [];
function stats(values: number[]) {
  values.sort((a, b) => a - b);
  return [0.5, 0.95, 0.99].map((p) => values[Math.ceil(values.length * p) - 1]);
}
function start() {
  return new Worker(
    name,
    async (job) => {
      const r = await fetch(
        "http://127.0.0.1:" + address.port + "/" + job.data.id,
        { signal: AbortSignal.timeout(2000) },
      );
      assert.equal(await r.text(), "ok");
    },
    { connection, concurrency: 5 },
  );
}
let worker = start();
try {
  await worker.waitUntilReady();
  await worker.close();
  const jobs = Array.from({ length: 1000 }, (_, id) => ({
    name: "mock",
    data: { id },
    opts: { removeOnComplete: true },
  }));
  await queue.addBulk(jobs);
  assert.equal(await queue.getWaitingCount(), 1000);
  const restart = Date.now();
  worker = start();
  let first = 0;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("worker timeout")), 60000);
    worker.on("failed", (_, e) => {
      clearTimeout(timer);
      reject(e);
    });
    worker.on("completed", (job) => {
      first ||= Date.now();
      waits.push(job.processedOn! - job.timestamp);
      times.push(job.finishedOn! - job.timestamp);
      if (times.length === 1000) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  console.log({
    jobs: times.length,
    elapsed: Date.now() - restart,
    first: first - restart,
    wait: stats(waits),
    completion: stats(times),
  });
  const due = Date.now();
  const m = await prisma.monitor.create({
    data: {
      url: "https://heartbeat.invalid/benchmark",
      ownerId: 1,
      due,
      period: 60,
      status: "Up",
      paused: false,
      settings: { kind: "Heartbeat", alerts: true },
    },
  });
  try {
    await processCheck({ id: m.id, due });
    assert.equal(await prisma.incident.count({ where: { mid: m.id } }), 0);
    const second = Date.now();
    await prisma.monitor.update({ where: { id: m.id }, data: { due: second } });
    await processCheck({ id: m.id, due: second });
    const detected = Date.now();
    assert.equal(await prisma.incident.count({ where: { mid: m.id } }), 1);
    for (let i = 0; i < 150; i++) {
      const alert = await prisma.alert.findFirst({
        where: { mid: m.id, sent: { not: null } },
      });
      if (alert) {
        const inbox = await (
          await fetch("http://mail:8025/api/v1/messages")
        ).json();
        assert(inbox.messages.some((msg: any) => msg.Subject.endsWith("Down")));
        console.log({
          secondCheckToCommit: detected - second,
          alertToSmtp: Number(alert.sent) - Number(alert.ts),
        });
        break;
      }
      assert(i < 149, "mail timeout");
      await sleep(100);
    }
  } finally {
    await prisma.monitor.delete({ where: { id: m.id } });
  }
} finally {
  await worker.close();
  await queue.close();
  http.close();
  await prisma.$disconnect();
}
