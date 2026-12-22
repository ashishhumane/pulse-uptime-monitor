import { prisma } from "../../database/prisma.ts";
import { dispatch } from "../notifications/channels.ts";

export const day = 86400000;
export async function compare(uid: number, days: number, now = Date.now()) {
  const monitors = await prisma.$queryRaw<
    {
      id: number;
      url: string;
      settings: { name?: string } | null;
      samples: bigint;
      uptime: string | null;
      mean: string | null;
      p50: number | null;
      p95: number | null;
      p99: number | null;
    }[]
  >`WITH ranked AS (
 SELECT p.mid,p.ms,p.ok,ROW_NUMBER() OVER(PARTITION BY p.mid,p.ok ORDER BY p.ms) AS rn,COUNT(*) OVER(PARTITION BY p.mid,p.ok) AS n
 FROM probes p JOIN monitors m ON p.mid=m.id WHERE m.owner_id=${uid} AND p.ts>=${now - days * day} AND p.ts<=${now})
 SELECT m.id,m.url,m.settings,COUNT(r.mid) samples,AVG(r.ok)*100 uptime,AVG(IF(r.ok,r.ms,NULL)) mean,
 MAX(IF(r.ok AND rn=CEIL(n*0.50),ms,NULL)) p50,
 MAX(IF(r.ok AND rn=CEIL(n*0.95),ms,NULL)) p95,
 MAX(IF(r.ok AND rn=CEIL(n*0.99),ms,NULL)) p99
 FROM monitors m LEFT JOIN ranked r ON m.id=r.mid WHERE m.owner_id=${uid} GROUP BY m.id ORDER BY m.id`;
  return monitors.map(
    ({ id, url, settings, samples, uptime, mean, p50, p95, p99 }) => ({
      id,
      name: settings?.name || new URL(url).hostname,
      samples,
      uptime: uptime == null ? null : Number(uptime),
      mean: mean == null ? null : Math.round(Number(mean)),
      p50,
      p95,
      p99,
    }),
  );
}
export function next(frequency: string, now = Date.now()) {
  const t = new Date(now);
  if (frequency === "Weekly") return now + 7 * day;
  if (frequency === "Monthly")
    return Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 1, 8);
  return null;
}
export async function sendReports() {
  const due = await prisma.$queryRaw<
    {
      uid: number;
      email: string;
      frequency: string;
      due: bigint;
      sla: number;
    }[]
  >`SELECT p.*,u.email FROM preferences p JOIN users u ON p.uid=u.id WHERE p.due<=${Date.now()} LIMIT 20`;
  for (const p of due) {
    const lease = Date.now() + 900000;
    const r = await prisma.preference.updateMany({
      where: { uid: p.uid, due: p.due },
      data: { due: lease },
    });
    if (!r.count) continue;

    const days = p.frequency === "Weekly" ? 7 : 30;
    const list = await compare(p.uid, days);
    const text = list
      .map(
        (m) =>
          m.name +
          " · " +
          (m.uptime === null
            ? "No checks"
            : m.uptime.toFixed(3) +
              "% uptime · " +
              (m.uptime >= p.sla ? "Met" : "Missed") +
              " SLA · P95 " +
              (m.p95 == null ? "—" : m.p95 + " ms")),
      )
      .join("\n");
    await dispatch(
      "Email",
      p.email,
      "Pulse · " + p.frequency + " report",
      "Last " + days + " days · SLA " + p.sla + "%\n" + (text || "No monitors"),
    );
    await prisma.preference.updateMany({
      where: { uid: p.uid, due: lease },
      data: { due: next(p.frequency) },
    });
  }
}
