import { log } from "../runtime/log.ts";
import { Queue } from "bullmq";
import { prisma } from "../database/prisma.ts";
import { connection, region } from "../config/environment.ts";
import { schema } from "@pulse/shared/monitor";
export const queue = new Queue("uptime-" + region, { connection });
export async function schedule() {
  const list = await prisma.monitor.findMany({
    where: { paused: false, due: { lte: Date.now() } },
    select: { id: true, due: true, settings: true, cursor_no: true },
  });
  for (const { id, due, settings, cursor_no } of list) {
    const parsed = schema.safeParse(settings ?? {});
    if (!parsed.success) {
      log.warn({ monitorId: id }, "Invalid monitor settings");
      continue;
    }
    const { regions } = parsed.data;
    if (regions[(cursor_no ?? 0) % regions.length] === region)
      await queue.add(
        "check",
        { id, due: Number(due) },
        {
          jobId: id + "-" + due,
          attempts: 4,
          backoff: { type: "exponential", delay: 3000, jitter: 0.25 },
          removeOnComplete: true,
          removeOnFail: true,
        },
      );
  }
}
