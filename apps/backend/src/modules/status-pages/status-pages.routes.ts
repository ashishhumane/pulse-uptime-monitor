import { Prisma } from "../../generated/prisma/client.ts";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../database/prisma.ts";
import { maintenanceEnd, schema as monitorSchema } from "@pulse/shared/monitor";

export const pages = Router();
export const published = Router();
const schema = z.object({
  title: z.string().trim().min(1).max(100),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{2,63}$/),
  published: z.boolean(),
  announcement: z.string().max(1000),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  components: z
    .array(
      z.object({
        mid: z.number().int(),
        label: z.string().trim().min(1).max(80),
        group: z.string().trim().max(60),
      }),
    )
    .min(1)
    .max(100),
});
pages.get("/", async (_, res) =>
  res.json(
    await prisma.statusPage.findMany({
      where: { uid: res.locals.user.id },
      select: { id: true, config: true },
    }),
  ),
);

pages.post("/", async (req, res) => {
  const result = schema.safeParse(req.body);
  if (!result.success)
    return res
      .status(400)
      .send(
        "Choose a component with a public label and a lowercase slug of 3–64 letters, numbers or hyphens.",
      );
  const data = result.data,
    uid = res.locals.user.id,
    ids = data.components.map((c) => c.mid);
  const owned = await prisma.monitor.count({
    where: { ownerId: uid, id: { in: ids } },
  });
  if (owned !== ids.length) return res.sendStatus(400);
  try {
    const vals = { slug: data.slug, published: data.published, config: data };
    if (req.body.id) {
      const r = await prisma.statusPage.updateMany({
        where: { uid, id: Number(req.body.id) },
        data: vals,
      });
      return res.sendStatus(r.count ? 204 : 404);
    }
    await prisma.statusPage.create({ data: { ...vals, uid } });

    res.sendStatus(201);
  } catch (e: any) {
    if (e.code === "P2002")
      return res.status(409).send("That slug is already in use.");
    throw e;
  }
});
pages.delete("/:id", async (req, res) => {
  await prisma.statusPage.deleteMany({
    where: { uid: res.locals.user.id, id: Number(req.params.id) },
  });
  res.sendStatus(204);
});
pages.post("/:slug/subscribe", async (req, res) => {
  const p = await prisma.statusPage.findUnique({
    where: { slug: req.params.slug, published: true },
  });
  if (!p) return res.sendStatus(404);
  const pair = { page_id: p.id, uid: res.locals.user.id };
  if (req.body?.enabled === true)
    await prisma.subscription.createMany({
      data: [pair],
      skipDuplicates: true,
    });
  else await prisma.subscription.deleteMany({ where: pair });
  res.sendStatus(204);
});
const cache = new Map<
  number,
  { data: object; config: string; until: number }
>();
published.get("/:slug", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const p = await prisma.statusPage.findUnique({
    where: { slug: req.params.slug, published: true },
  });
  if (!p) return res.sendStatus(404);
  const now = Date.now(),
    config = JSON.stringify(p.config),
    prior = cache.get(p.id);
  if (prior && prior.until > now && prior.config === config)
    return res.json(prior.data);
  const { title, announcement, color, components } = schema.parse(p.config);
  const since = now - 30 * 86400000;
  const list = await prisma.monitor.findMany({
    where: { ownerId: p.uid, id: { in: components.map((c) => c.mid) } },
    select: {
      id: true,
      settings: true,
      paused: true,
      status: true,
      incidents: {
        where: {
          manual: false,
          OR: [{ closed: null }, { closed: { gte: since } }],
        },
        orderBy: { opened: "desc" },
        take: 5,
        select: { opened: true, closed: true },
      },
    },
  });

  const byId = new Map(list.map((m) => [m.id, m]));
  const stats = list.length
    ? await prisma.$queryRaw<
        { mid: number; uptime: unknown }[]
      >`SELECT mid,AVG(ok)*100 uptime FROM probes WHERE mid IN (${Prisma.join([...byId.keys()])}) AND ts>=${since} GROUP BY mid`
    : [];
  const uptime = new Map(stats.map((row) => [row.mid, row.uptime]));
  const result = [];
  for (const { mid, label, group } of components) {
    const m = byId.get(mid);
    if (!m) continue;

    const outages = m.incidents;
    const o = monitorSchema.parse(m.settings ?? {});

    result.push({
      label,
      group,
      status: m.paused
        ? "Paused"
        : maintenanceEnd(o, now)
          ? "Maintenance"
          : m.status,
      uptime: uptime.get(mid) ?? null,
      outages,
    });
  }
  const data = { title, color, announcement, components: result, updated: now };
  if (cache.size > 200) cache.clear();
  cache.set(p.id, { data, config, until: now + 15000 });
  res.json(data);
});
