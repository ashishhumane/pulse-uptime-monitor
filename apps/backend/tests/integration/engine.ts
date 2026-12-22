import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { prisma } from "../../src/database/prisma.ts";
import { cleanup } from "../fixtures.ts";

import { setTimeout as sleep } from "node:timers/promises";
const key = randomBytes(32).toString("hex");
const email = key + "@example.test";
const { id: uid } = await prisma.user.create({ data: { email } });
const worker = spawn(
  process.execPath,
  [
    "--import",
    "tsx",
    fileURLToPath(
      new URL("../../src/workers/monitor.worker.ts", import.meta.url),
    ),
  ],
  {
    env: { ...process.env, CHECK_REGION: "test", CHECK_REGIONS: "local,test" },
    stdio: "inherit",
  },
);
const post = async (path: string, body: object = {}, token = "") =>
  fetch("http://127.0.0.1:3100/api/" + path, {
    method: "POST",
    headers: {
      "X-Uptime": "1",
      cookie: "pulse=" + key,
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(body),
  });
try {
  await prisma.session.create({
    data: {
      uid,
      token: createHash("sha256").update(key).digest("hex"),
      expires: Date.now() + 90000,
    },
  });
  async function create(kind: string, opts: object = {}) {
    const r = await post("monitors", {
      url:
        kind === "Heartbeat" || "start" in opts
          ? "https://example.com/" + randomUUID()
          : "https://example.com/",
      period: 60,
      settings: { kind, ...opts },
    });
    assert.equal(r.status, 201, await r.text());
    return (
      await prisma.monitor.findFirstOrThrow({
        where: { ownerId: uid },
        orderBy: { id: "desc" },
      })
    ).id;
  }
  async function result(id: number, count = 1) {
    for (let i = 0; i < 60; i++) {
      const list = await prisma.probe.findMany({
        where: { mid: id },
        orderBy: { id: "desc" },
      });
      if (list.length >= count) return list[0];
      await sleep(300);
    }
    throw Error("Worker timed out");
  }
  const id = await create("Heartbeat", { regions: ["local", "test"] });
  const path = "monitors/" + id;
  const first = (await (await post(path + "/heartbeat-token")).json()).token;
  const second = (await (await post(path + "/heartbeat-token")).json()).token;
  assert.equal((await post("heartbeat", {}, first)).status, 401);
  assert.equal((await post("heartbeat", {}, second)).status, 204);
  assert.equal((await post(path + "/check")).status, 202);
  const h = await result(id);
  assert.equal(h.region, "local");
  assert.equal(h.ok, true);
  assert.equal((await post(path + "/check")).status, 429);
  await prisma.monitor.update({ where: { id }, data: { due: Date.now() } });
  assert.equal((await result(id, 2)).region, "test");
  const paused = await create("HTTP", {
    start: Date.now() - 1000,
    end: Date.now() + 60000,
  });
  assert.equal((await post("monitors/" + paused + "/check")).status, 409);
  for (const kind of ["HTTP", "DNS", "TCP", "Ping"]) {
    const mid = await create(kind, { threshold: 1, timeout: 4 });
    const stored = await prisma.monitor.findUniqueOrThrow({
      where: { id: mid },
    });
    assert.equal(
      stored.check_key,
      kind + ":" + (kind === "TCP" ? "443" : kind === "DNS" ? "A" : "GET"),
    );
    const probe = await result(mid);
    console.log(kind, probe.detail);
    if (kind === "HTTP") assert.equal(probe.ok, true);
  }
  console.log(
    "Heartbeat, manual check, maintenance and regional worker tests passed",
  );
} finally {
  worker.kill();
  await cleanup(email);
  await prisma.$disconnect();
}
