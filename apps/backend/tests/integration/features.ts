import { prisma } from "../../src/database/prisma.ts";
import { cleanup } from "../fixtures.ts";
import { randomBytes, createHash } from "node:crypto";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";

import { sendReports } from "../../src/modules/reports/reports.service.ts";
assert.equal(process.env.SMTP_HOST, "127.0.0.1");
const origin = "http://127.0.0.1:3100/api/";
const key = randomBytes(32).toString("hex"),
  email = key + "@example.test";
const { id: uid } = await prisma.user.create({ data: { email } });
async function request(
  path: string,
  method = "GET",
  data?: object,
  status = 200,
  authenticated = true,
) {
  const res = await fetch(origin + path, {
    method,
    headers: {
      cookie: authenticated ? "pulse=" + key : "",
      "X-Uptime": "1",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  const body = await res.text();
  assert.equal(
    res.status,
    status,
    path + " " + res.status + " " + body.slice(0, 100),
  );
  return res.headers.get("Content-Type")?.includes("application/json")
    ? JSON.parse(body)
    : body;
}
async function until(test: () => Promise<boolean>) {
  for (let i = 0; i < 30; i++) {
    if (await test()) return;
    await sleep(500);
  }
  throw Error("Timed out");
}
try {
  await prisma.session.create({
    data: {
      uid,
      token: createHash("sha256").update(key).digest("hex"),
      expires: Date.now() + 90000,
    },
  });
  assert.equal((await request("billing")).enabled, false);
  await request("billing/checkout", "POST", {}, 503);
  const base = {
    url: "https://example.com",
    period: 60,
    settings: { name: "Private", expected: 418 },
  };
  await request("monitors", "POST", base, 201);
  const [{ id: mid }] = await request("monitors");
  await request(
    "incidents",
    "POST",
    { mid, title: "Internal", severity: "Major" },
    201,
  );
  const [{ id }] = (await request("incidents")).list;
  await request(
    "incidents/" + id,
    "PATCH",
    { action: "Acknowledge", severity: "Critical", note: "Sensitive" },
    204,
  );
  const saved = await request("incidents");
  assert(saved.list[0].acknowledged);
  assert.equal(saved.notes.length, 1);
  const page = {
    slug: key,
    title: "Demo",
    color: "#123abc",
    announcement: "Maintenance tonight",
    components: [{ mid, label: "Store", group: "Shop" }],
    published: false,
  };
  await request("pages", "POST", page, 201);
  const [p] = await request("pages");
  const pub = "public/" + key;
  await request(pub, "GET", undefined, 404, false);
  await request("pages", "POST", { ...page, id: p.id, published: true }, 204);
  const published = await request(pub, "GET", undefined, 200, false);
  assert.equal(published.components[0].label, "Store");
  assert(
    !/Sensitive|example.com|Private|Internal/.test(JSON.stringify(published)),
  );
  await request("pages/" + key + "/subscribe", "POST", { enabled: true }, 204);
  await until(async () => (await request("monitors"))[0].failures === 1);
  await request("monitors/" + mid + "/check", "POST", {}, 202);
  await until(async () => (await request("monitors"))[0].status === "Down");
  const inbox = async () =>
    (
      await (await fetch("http://127.0.0.1:8025/api/v1/messages")).json()
    ).messages.filter((m: any) => m.To[0].Address === email);
  await until(async () =>
    (await inbox()).some(
      (m: any) => m.Subject.includes("Store") && m.Subject.endsWith("Down"),
    ),
  );
  await request("pages", "POST", { ...page, id: p.id }, 204);
  await request(pub, "GET", undefined, 404, false);
  await request("monitors/" + mid, "PUT", { ...base, settings: {} }, 204);
  await until(async () => (await request("monitors"))[0].status === "Up");
  assert(
    !(await request("incidents")).list.find((i: any) => i.id === id).closed,
  );
  await request(
    "incidents/" + id,
    "PATCH",
    { action: "Resolve", severity: "Minor" },
    204,
  );
  await request("reports", "POST", { sla: 99.99, frequency: "Weekly" }, 204);
  const report = await request("reports");
  assert.equal(report.monitors[0].samples, 3);
  assert(report.monitors[0].p99 > 0);
  await prisma.preference.update({
    where: { uid },
    data: { due: Date.now() - 1 },
  });
  await sendReports();
  await until(async () =>
    (await inbox()).some((m: any) => m.Subject.includes("Weekly")),
  );
  console.log(
    "Passed incident lifecycle, subscriber email, visibility and privacy, percentiles, weekly report and disabled billing",
  );
} finally {
  await cleanup(email);
  await prisma.$disconnect();
}
