import { deferFailedCheck } from "../engine/failed-jobs.ts";
import { redis } from "../runtime/redis.ts";
import { heartbeat } from "../runtime/workers.ts";
import { batchSize, pruneProbes, retentionDays } from "../engine/retention.ts";
import { onShutdown, poll } from "../runtime/lifecycle.ts";
import { log } from "../runtime/log.ts";
import { prisma } from "../database/prisma.ts";
import { Worker } from "bullmq";
import { connection, region } from "../config/environment.ts";
import { schedule, queue } from "../engine/scheduler.ts";
import { processCheck } from "../engine/process-check.ts";
const days = retentionDays();
const worker = new Worker(
  "uptime-" + region,
  async (job) => {
    try {
      await processCheck(job.data);
    } catch (error) {
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
        try {
          await deferFailedCheck(job.data.id, job.data.due);
        } catch {
          log.error({ jobId: job.id }, "Could not defer failed monitor");
        }
      }
      throw error;
    }
  },
  {
    connection,
    concurrency: 5,
  },
);

worker.on("failed", (job) =>
  log.error({ jobId: job?.id }, "Monitor check failed"),
);
worker.on("error", () => log.error("Monitor worker error"));
queue.on("error", () => log.error("Monitor queue error"));
const stop = poll("monitor checks", 2000, async () => {
  await schedule();
  if (worker.isRunning() && !worker.isPaused())
    await heartbeat("monitor-" + region);
});
const stopCleanup = poll("probe retention", 60000, async () => {
  const count = await pruneProbes(
    days,
    (cutoff) =>
      prisma.$executeRaw`DELETE FROM probes WHERE ts < ${cutoff} ORDER BY ts,id LIMIT ${batchSize}`,
  );
  if (count) log.info({ count }, "Expired probes removed");
});
onShutdown("monitor", async () => {
  await Promise.all([stop(), stopCleanup(), worker.close()]);
  await queue.close();
  redis.disconnect();
  await prisma.$disconnect();
});
