import { limitStore } from "../../middleware/throttle.ts";
import { Router } from "express";
import { prisma } from "../../database/prisma.ts";

import { createHash, randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
const tokenHash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const heartbeat = Router();
heartbeat.post(
  "/heartbeat",
  rateLimit({ store: limitStore("heartbeat"), windowMs: 60000, limit: 120 }),
  async (req, res) => {
    const token = req
      .get("Authorization")
      ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if (!token) return res.sendStatus(401);
    const r = await prisma.heartbeat.updateMany({
      where: { token: tokenHash(token) },
      data: { last_seen: Date.now() },
    });
    res.sendStatus(r.count ? 204 : 401);
  },
);
export const heartbeatTokens = Router();
heartbeatTokens.post("/monitors/:id/heartbeat-token", async (req, res) => {
  const m = await prisma.monitor.findFirst({
    where: {
      id: Number(req.params.id),
      ownerId: res.locals.user.id,
      settings: { path: "$.kind", equals: "Heartbeat" },
    },
    select: { id: true },
  });
  if (!m) return res.sendStatus(404);
  const token = randomBytes(32).toString("hex"),
    hash = tokenHash(token);
  await prisma.heartbeat.upsert({
    where: { mid: m.id },
    create: { mid: m.id, token: hash },
    update: { token: hash, last_seen: null },
  });

  res.json({ token });
});
