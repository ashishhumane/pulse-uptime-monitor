import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../database/prisma.ts";

export const incidents = Router();
const severity = z.enum(["Minor", "Major", "Critical"]);
const fields = z.object({
  severity,
  assignee: z.string().trim().max(100).default(""),
  cause: z.string().trim().max(1000).default(""),
  note: z.string().trim().max(1000).default(""),
  action: z.enum(["Save", "Acknowledge", "Resolve"]).default("Save"),
});
incidents.get("/", async (_, res) => {
  const uid = res.locals.user.id;
  const list = (
    await prisma.incident.findMany({
      where: { monitors: { ownerId: uid } },
      include: { monitors: { select: { url: true } } },
      orderBy: { opened: "desc" },
    })
  ).map(({ monitors, mid, opened, closed, ...i }) => ({
    ...i,
    manual: Number(i.manual),
    url: monitors?.url,
    mid: Number(mid),
    opened: Number(opened),
    closed: closed === null ? null : Number(closed),
  }));
  const notes = await prisma.note.findMany({
    where: { incidents: { monitors: { ownerId: uid } } },
    orderBy: { id: "desc" },
  });

  const closed = list.filter((i) => !i.manual && i.closed);
  const gaps: number[] = [],
    last = new Map<number, number>();
  for (const i of [...list].reverse().filter((i) => !i.manual)) {
    if (last.has(i.mid)) gaps.push(i.opened - last.get(i.mid)!);
    if (i.closed) last.set(i.mid, i.closed);
  }
  const avg = (a: number[]) =>
    a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
  res.json({
    list,
    notes,
    mttr: avg(closed.map((i) => Number(i.closed) - i.opened)),
    mtbf: avg(gaps),
  });
});
incidents.post("/", async (req, res) => {
  const data = z
    .object({
      mid: z.coerce.number().int(),
      title: z.string().trim().min(1).max(120),
      severity,
    })
    .safeParse(req.body);
  if (!data.success) return res.sendStatus(400);
  const { mid, title, severity: level } = data.data;
  const monitor = await prisma.monitor.findFirst({
    where: { id: mid, ownerId: res.locals.user.id },
    select: { id: true },
  });
  if (!monitor) return res.sendStatus(404);
  await prisma.incident.create({
    data: { mid, opened: Date.now(), manual: true, title, severity: level },
  });
  res.sendStatus(201);
});

incidents.patch("/:id", async (req, res) => {
  const parsed = fields.safeParse(req.body);
  if (!parsed.success) return res.sendStatus(400);
  const { action, assignee, cause, note, severity: level } = parsed.data;
  const status = await prisma.$transaction(async (tx) => {
    const [i] = await tx.$queryRaw<
      {
        id: number;
        manual: number;
        closed: bigint | null;
        acknowledged: bigint | null;
      }[]
    >`SELECT i.id,i.manual,i.closed,i.acknowledged FROM incidents i JOIN monitors m ON m.id=i.mid WHERE i.id=${Number(req.params.id)} AND m.owner_id=${res.locals.user.id} FOR UPDATE`;
    if (!i) return 404;
    if (action === "Resolve" && (!i.manual || i.closed)) return 409;
    const now = Date.now();
    const message = [
      action === "Save"
        ? "Updated"
        : action === "Resolve"
          ? "Resolved"
          : "Acknowledged",
      level,
      assignee,
      note,
    ]
      .filter(Boolean)
      .join(" · ");
    await tx.incident.update({
      where: { id: i.id },
      data: {
        severity: level,
        assignee,
        cause,
        acknowledged: i.acknowledged ?? (action === "Acknowledge" ? now : null),
        closed: action === "Resolve" ? now : i.closed,
        notes: { create: { ts: now, message } },
      },
    });
    return 204;
  });
  if (status === 409)
    return res.status(409).send("Automatic incidents resolve on recovery.");
  res.sendStatus(status);
});
