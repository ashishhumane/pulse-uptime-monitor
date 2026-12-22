import { prisma } from "../database/prisma.ts";
import { redis } from "../runtime/redis.ts";
import { region } from "../config/environment.ts";
const stream = "pulse:failed:checks";
export async function deferFailedCheck(
  id: number,
  due: number,
  now = Date.now(),
) {
  const next = now + 60000;
  const result = await prisma.monitor.updateMany({
    where: { id, due, paused: false },
    data: { due: next },
  });
  if (!result.count) return null;
  return redis.xadd(
    stream,
    "MAXLEN",
    "1000",
    "*",
    "mid",
    String(id),
    "due",
    String(next),
    "region",
    region,
  );
}
export async function failedJobs() {
  const now = Date.now();
  const where = { attempts: { gte: 5 }, next_try: { lte: now } };
  const select = { id: true, mid: true, ts: true, attempts: true };
  const [checks, alerts, subscribers] = await Promise.all([
    redis.xrevrange(stream, "+", "-", "COUNT", 50),
    prisma.alert.findMany({
      where: { ...where, sent: null, channel: "Email" },
      select: { ...select, last_error: true },
      take: 50,
      orderBy: { id: "desc" },
    }),
    prisma.mailJob.findMany({
      where,
      select,
      take: 50,
      orderBy: { id: "desc" },
    }),
  ]);
  return {
    recentCheckFailures: checks.map(([id, fields]) => ({
      id,
      monitor: fields[1],
      retryAt: Number(fields[3]),
      region: fields[5],
    })),
    alerts,
    subscribers,
  };
}
export async function retryFailure(type: string, id: string) {
  const now = Date.now();
  if (type === "check") {
    if (!/^\d{1,20}-\d{1,20}$/.test(id)) return false;
    const [entry] = await redis.xrange(stream, id, id);
    if (!entry) return false;
    const fields = entry[1],
      due = Number(fields[3]);
    if (due <= now) return false;
    const changed = await prisma.monitor.updateMany({
      where: { id: Number(fields[1]), paused: false, due },
      data: { due: now },
    });
    return changed.count === 1;
  }
  if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n)
    return false;
  const where = {
    id: BigInt(id),
    attempts: { gte: 5 },
    next_try: { lte: now },
  };
  const data = { attempts: 0, next_try: 0 };
  if (type === "alert")
    return (
      (
        await prisma.alert.updateMany({
          where: { ...where, sent: null, channel: "Email" },
          data: { ...data, last_error: null },
        })
      ).count === 1
    );
  if (type === "subscriber")
    return (await prisma.mailJob.updateMany({ where, data })).count === 1;
  return false;
}
