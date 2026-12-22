import { Router } from "express";
import { prisma } from "../../database/prisma.ts";

import type { RequestHandler } from "express";
import { maintenanceEnd, schema } from "@pulse/shared/monitor";
import { regions } from "../../config/environment.ts";
import { target, resolvePublic } from "../../engine/checkers/http.ts";
import { plan, restriction } from "../billing/plans.service.ts";
import { channels } from "../notifications/channels.ts";
export const monitors = Router();
monitors.get("/regions", (_, res) => res.json(regions));
monitors.post("/monitors/:id/check", async (req, res) => {
  const m = await prisma.monitor.findFirst({
    where: { id: Number(req.params.id), ownerId: res.locals.user.id },
  });
  if (!m) return res.sendStatus(404);
  const now = Date.now();
  if (m.paused || maintenanceEnd(schema.parse(m.settings ?? {})))
    return res
      .status(409)
      .send("Resume monitoring or wait for maintenance to finish.");
  if (Number(m.due) <= now) return res.status(202).json({ queued: true });
  const updated = await prisma.monitor.updateMany({
    where: {
      id: m.id,
      due: m.due,
      paused: false,
      last_manual: { lt: now - 15000 },
    },
    data: { due: now, last_manual: now },
  });
  if (!updated.count)
    return res.status(429).send("Wait 15 seconds between manual checks.");
  res.status(202).json({ queued: true });
});
monitors.get("/monitors", async (_, res) => {
  const ownerId: number = res.locals.user.id;
  const [list, stats, recent] = await Promise.all([
    prisma.monitor.findMany({
      where: { ownerId },
      orderBy: { id: "desc" },
      include: {
        incidents: {
          orderBy: { opened: "desc" },
          take: 10,
          select: { opened: true, closed: true },
        },
      },
    }),
    prisma.$queryRaw<
      { mid: number; uptime: number }[]
    >`SELECT p.mid,AVG(p.ok)*100 uptime FROM probes p JOIN monitors m ON p.mid=m.id WHERE m.owner_id=${ownerId} AND p.ts>=${Date.now() - 86400000} GROUP BY p.mid`,
    prisma.$queryRaw<
      {
        mid: number;
        ts: bigint;
        ok: boolean;
        ms: number;
        detail: string;
        region: string;
      }[]
    >`SELECT m.id AS mid,h.ts,h.ok,h.ms,h.detail,h.region FROM monitors m JOIN LATERAL (SELECT id,ts,ok,ms,detail,region FROM probes WHERE mid=m.id ORDER BY ts DESC,id DESC LIMIT 48) h ON TRUE WHERE m.owner_id=${ownerId} ORDER BY m.id DESC,h.ts DESC,h.id DESC`,
  ]);
  const histories = new Map<number, Omit<(typeof recent)[number], "mid">[]>();
  for (const { mid, ...probe } of recent) {
    const items = histories.get(mid) ?? [];
    items.push(probe);
    histories.set(mid, items);
  }
  const uptime = new Map(stats.map((r) => [r.mid, Number(r.uptime)]));
  res.json(
    list.map(({ ownerId, ...m }) => ({
      ...m,
      owner_id: ownerId,
      paused: Number(m.paused),
      cert_warn: Number(m.cert_warn),
      history: (histories.get(m.id) ?? []).map((p) => ({
        ...p,
        ok: Number(p.ok),
      })),
      uptime: uptime.get(m.id) ?? null,
    })),
  );
});

const save: RequestHandler = async (req, res) => {
  try {
    const u = target(req.body.url),
      period = req.body.period,
      uid = res.locals.user.id;
    if (u.href.length > 700 || ![60, 300, 600].includes(period)) throw Error();
    const parsed = schema.safeParse(req.body.settings ?? {});
    if (!parsed.success)
      return res.status(400).send(parsed.error.issues[0].message);
    if (parsed.data.sslDays && u.protocol !== "https:")
      return res.status(400).send("Certificate checks require HTTPS.");
    const settings = parsed.data;
    const limit = await restriction(uid, period, parsed.data);
    if (limit) return res.status(403).send(limit);
    const o = parsed.data;
    if (
      new Set(o.channels).size !== o.channels.length ||
      o.channels.some((k) => !channels().includes(k))
    )
      return res.status(400).send("Only email notifications are enabled.");
    if (!o.regions.every((r) => regions.includes(r)))
      return res.status(400).send("Unavailable check region.");
    if (o.kind === "HTTP" && o.method === "POST" && u.protocol !== "https:")
      return res.status(400).send("POST checks require HTTPS.");
    if (o.kind !== "Heartbeat" && o.kind !== "DNS") await resolvePublic(u);
    if (o.kind !== "HTTP" && o.method !== "GET")
      return res.status(400).send("Only HTTP checks accept method settings.");
    if (req.method === "PUT") {
      const prior = await prisma.monitor.findFirst({
        where: { ownerId: uid, id: Number(req.params.id) },
        select: { settings: true },
      });
      if (!prior) return res.sendStatus(404);
      if (schema.parse(prior.settings ?? {}).kind !== o.kind)
        return res.status(400).send("Create a new monitor to change type.");
    }
    if (o.kind === "DNS" && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname))
      return res.status(400).send("Use a DNS hostname.");
    if (req.method === "PUT") {
      const updated = await prisma.monitor.updateMany({
        where: { ownerId: uid, id: Number(req.params.id), url: u.href },
        data: { period, settings, due: Date.now() },
      });
      return res.sendStatus(updated.count ? 204 : 404);
    }
    const p = await plan(uid);
    const created = await prisma.$transaction(async (tx) => {
      // Serialize quota checks for concurrent requests from this user.
      await tx.$queryRaw`SELECT id FROM users WHERE id=${uid} FOR UPDATE`;
      if (
        p.enabled &&
        (await tx.monitor.count({ where: { ownerId: uid } })) >= p.max
      )
        return false;
      await tx.monitor.create({
        data: {
          ownerId: uid,
          url: u.href,
          period,
          due: Date.now() + (o.kind === "Heartbeat" ? period * 1000 : 0),
          settings,
        },
      });
      return true;
    });
    if (!created)
      return res.status(403).send("Your plan monitor limit has been reached.");

    res.sendStatus(201);
  } catch (e: any) {
    res
      .status(400)
      .send(
        e.code === "P2002"
          ? "Already monitored"
          : "Use a public HTTP(S) URL and valid interval.",
      );
  }
};
monitors.post("/monitors", save);
monitors.put("/monitors/:id", save);
monitors.patch("/monitors/:id", async (req, res) => {
  const changed =
    await prisma.$executeRaw`UPDATE monitors SET paused=NOT paused,due=${Date.now()} WHERE id=${Number(req.params.id)} AND owner_id=${res.locals.user.id}`;
  res.sendStatus(changed ? 204 : 404);
});
monitors.delete("/monitors/:id", async (req, res) => {
  const removed = await prisma.monitor.deleteMany({
    where: { id: Number(req.params.id), ownerId: res.locals.user.id },
  });
  res.sendStatus(removed.count ? 204 : 404);
});
