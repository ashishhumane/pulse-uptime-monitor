import { Router } from "express";
import { prisma } from "../../database/prisma.ts";
import { z } from "zod";
import { next, day, compare } from "./reports.service.ts";
export const reports = Router();
reports.get("/", async (req, res) => {
  const uid = res.locals.user.id,
    days = Number(req.query.days || 7);
  if (![1, 7, 30].includes(days)) return res.sendStatus(400);
  const prefs = await prisma.preference.findUnique({
    where: { uid },
    select: { sla: true, frequency: true, due: true },
  });
  const trend =
    await prisma.$queryRaw`SELECT FLOOR(p.ts/${days === 1 ? 3600000 : day}) bucket,COUNT(*) samples,AVG(ok)*100 uptime,AVG(IF(ok,ms,NULL)) latency FROM probes p JOIN monitors m ON p.mid=m.id WHERE owner_id=${uid} AND ts>=${Date.now() - days * day} GROUP BY bucket ORDER BY bucket`;

  res.json({
    prefs: prefs ?? { sla: 99.9, frequency: "Off", due: null },
    monitors: await compare(uid, days),
    trend,
  });
});
reports.post("/", async (req, res) => {
  const data = z
    .object({
      frequency: z.enum(["Weekly", "Monthly", "Off"]),
      sla: z.number().min(0).max(100),
    })
    .safeParse(req.body);
  if (!data.success) return res.sendStatus(400);
  const { sla, frequency } = data.data;
  const uid = res.locals.user.id,
    values = { sla, frequency, due: next(frequency) };
  await prisma.preference.upsert({
    where: { uid },
    create: { uid, ...values },
    update: values,
  });
  res.sendStatus(204);
});
