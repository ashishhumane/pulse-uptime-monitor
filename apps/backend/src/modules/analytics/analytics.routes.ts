import { deliveryState } from "../notifications/delivery.ts";
import { Router } from "express";
import { prisma } from "../../database/prisma.ts";
export const analytics = Router();
analytics.get("/summary", async (_, res) => {
  const uid = res.locals.user.id;
  const trend =
    await prisma.$queryRaw`SELECT FLOOR(ts/3600000)*3600000 AS bucket,COUNT(*) AS total,SUM(ok) AS good,SUM(IF(ok,ms,0)) AS latency FROM probes p JOIN monitors m ON m.id=p.mid WHERE owner_id=${uid} AND ts>=${Date.now() - 86400000} GROUP BY bucket ORDER BY bucket`;
  const alerts = await prisma.alert.findMany({
    where: { monitors: { ownerId: uid } },
    orderBy: { id: "desc" },
    take: 30,
    select: {
      id: true,
      mid: true,
      channel: true,
      event_name: true,
      ts: true,
      sent: true,
      attempts: true,
      next_try: true,
      last_error: true,
    },
  });
  res.json({
    trend,
    alerts: alerts.map((a) => ({ ...a, state: deliveryState(a, Date.now()) })),
    smtp: !!(process.env.SMTP_HOST && process.env.SMTP_FROM),
  });
});
analytics.get("/monitors/:id/analytics", async (req, res) => {
  const id = Number(req.params.id),
    days = Number(req.query.days ?? 1),
    page = Number(req.query.page ?? 0);
  if (
    !Number.isSafeInteger(id) ||
    ![1, 7, 30].includes(days) ||
    !Number.isInteger(page) ||
    page < 0 ||
    page > 10000
  )
    return res.sendStatus(400);
  const monitor = await prisma.monitor.findFirst({
    where: { id, ownerId: res.locals.user.id },
    select: {
      id: true,
      url: true,
      settings: true,
      status: true,
      paused: true,
      cert_expiry: true,
    },
  });
  if (!monitor) return res.sendStatus(404);
  const now = Date.now(),
    since = now - days * 86400000,
    step = days === 1 ? 3600000 : days === 7 ? 21600000 : 86400000;
  const [stats] = await prisma.$queryRaw<
    object[]
  >`SELECT COUNT(*) total,AVG(ok)*100 uptime,MIN(IF(ok,ms,NULL)) fastest,MAX(IF(ok,ms,NULL)) slowest,AVG(IF(ok,ms,NULL)) mean FROM probes WHERE mid=${id} AND ts BETWEEN ${since} AND ${now}`;
  const chart =
    await prisma.$queryRaw`SELECT FLOOR((ts-${since})/${step}) bucket,AVG(IF(ok,ms,NULL)) latency,AVG(ok)*100 uptime FROM probes WHERE mid=${id} AND ts BETWEEN ${since} AND ${now} GROUP BY bucket ORDER BY bucket`;
  const incidents = await prisma.incident.findMany({
    where: {
      mid: id,
      manual: false,
      OR: [{ closed: null }, { closed: { gt: since } }],
      opened: { lt: now },
    },
    orderBy: { opened: "desc" },
    select: { opened: true, closed: true },
  });
  const downtime = incidents.reduce(
    (n, i) =>
      n +
      Math.min(now, Number(i.closed ?? now)) -
      Math.max(since, Number(i.opened)),
    0,
  );
  const history = await prisma.probe.findMany({
    where: { mid: id, ts: { gte: since, lte: now } },
    orderBy: [{ ts: "desc" }, { id: "desc" }],
    skip: page * 20,
    take: 20,
    select: { ts: true, ok: true, ms: true, detail: true, region: true },
  });
  res.json({
    monitor: { ...monitor, paused: Number(monitor.paused) },
    stats,
    chart,
    incidents,
    downtime,
    history: history.map((p) => ({ ...p, ok: Number(p.ok) })),
    since,
    step,
    now,
  });
});
