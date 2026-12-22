import { statusNotice } from "./reliability.ts";
import { prisma } from "../database/prisma.ts";
import { region } from "../config/environment.ts";

import { check } from "./checkers/http.ts";
import { schema, transition, maintenanceEnd } from "@pulse/shared/monitor";
export async function processCheck({ id, due }: { id: number; due: number }) {
  const m = await prisma.monitor.findUnique({
    where: { id, due, paused: false },
  });
  if (!m?.url || !m.period) return;
  const period = m.period;
  const o = schema.parse(m.settings ?? {});
  if (o.regions[(m.cursor_no ?? 0) % o.regions.length] !== region) return;
  const end = maintenanceEnd(o);
  if (end) {
    await prisma.monitor.updateMany({ where: { id, due }, data: { due: end } });
    return;
  }
  async function heartbeat() {
    const h = await prisma.heartbeat.findUnique({ where: { mid: id } });
    const ok =
      !!h?.last_seen &&
      Date.now() - Number(h.last_seen) <= period * 1000 + 5000;

    return {
      ok,
      detail: ok ? "Heartbeat received" : "Heartbeat overdue",
      ms: 0,
      expiry: null,
    };
  }
  const result =
    o.kind === "Heartbeat" ? await heartbeat() : await check(m.url, o);
  const now = Date.now();
  const { failures, status } = transition(
    m.status ?? "Pending",
    m.failures ?? 0,
    result.ok,
    result.ms,
    o.threshold,
  );
  await prisma.$transaction(async (tx) => {
    const updated = await tx.monitor.updateMany({
      where: { id, due, paused: false },
      data: {
        cursor_no: { increment: 1 },
        status,
        failures,
        due: now + period * 1000,
      },
    });
    if (!updated.count) return;
    await tx.probe.create({
      data: {
        mid: id,
        ts: now,
        ok: result.ok,
        ms: result.ms,
        detail: result.detail,
        region,
      },
    });
    const alert = async (event: string, detail = result.detail) => {
      if (event === "Down" || event === "Recovered") {
        await tx.$executeRaw`INSERT INTO mail_jobs(uid,page_id,mid,topic,ts) SELECT s.uid,p.id,${id},${event},${now} FROM subscriptions s JOIN status_pages p ON p.id=s.page_id WHERE p.uid=${m.ownerId} AND p.published=1 AND JSON_CONTAINS(p.config,JSON_OBJECT('mid',CAST(${id} AS UNSIGNED)),'$.components')`;
      }
      if (!o.alerts) return;
      for (const channel of o.channels) {
        if (channel !== "Email") continue;
        if (
          o.cooldown &&
          event === "Degraded" &&
          (await tx.alert.findFirst({
            where: {
              mid: id,
              channel,
              event_name: event,
              ts: { gt: now - o.cooldown * 60000 },
            },
            select: { id: true },
          }))
        )
          continue;
        const data = { mid: id, event_name: event, detail, ts: now, channel };
        await tx.alert.create({ data });
        if (event === "Down" && o.escalate)
          await tx.alert.create({
            data: {
              ...data,
              event_name: "Still down",
              next_try: now + o.escalate * 60000,
            },
          });
      }
    };

    const notice = statusNotice(m.status, status, result.ms);
    if (notice) await alert(notice.event, notice.detail);
    if (result.expiry) {
      const warn = o.sslDays > 0 && result.expiry - now <= o.sslDays * 86400000;
      if (warn && !m.cert_warn && o.alerts)
        await alert(
          "Certificate expiring",
          new Date(result.expiry).toISOString(),
        );
      await tx.monitor.update({
        where: { id },
        data: { cert_expiry: result.expiry, cert_warn: warn && o.alerts },
      });
    }
    if (status === "Down" && m.status !== "Down")
      await tx.incident.create({ data: { mid: id, opened: now } });
    if (result.ok)
      await tx.incident.updateMany({
        where: { mid: id, manual: false, closed: null },
        data: { closed: now },
      });
  });
}
