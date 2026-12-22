import { limitStore } from "../../middleware/throttle.ts";
import { Router } from "express";
import { prisma } from "../../database/prisma.ts";

import { rateLimit } from "express-rate-limit";
import { channels } from "./channels.ts";
export const notifications = Router();
notifications.get("/channels", (_, res) => res.json(channels()));
notifications.post(
  "/alerts/test",
  rateLimit({ store: limitStore("test-email"), limit: 5, windowMs: 60000 }),
  async (req, res) => {
    const channel = req.body?.channel;
    if (!channels().includes(channel)) return res.sendStatus(400);
    const inserted = await prisma.monitor.findFirst({
      where: { id: Number(req.body.mid ?? 0), ownerId: res.locals.user.id },
      select: { id: true },
    });
    if (inserted)
      await prisma.alert.create({
        data: {
          mid: inserted.id,
          channel,
          ts: Date.now(),
          event_name: "Test",
          detail: "Delivery check",
        },
      });

    res.sendStatus(inserted ? 202 : 404);
  },
);
notifications.post("/alerts/:id/retry", async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.sendStatus(404);
  const r = await prisma.alert.updateMany({
    where: {
      id: BigInt(req.params.id),
      channel: "Email",
      monitors: { ownerId: res.locals.user.id },
      sent: null,
      attempts: { gte: 5 },
      next_try: { lte: Date.now() },
    },
    data: { attempts: 0, next_try: 0, last_error: null },
  });

  res.sendStatus(r.count ? 202 : 404);
});
