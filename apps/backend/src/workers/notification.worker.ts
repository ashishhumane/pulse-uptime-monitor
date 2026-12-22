import { redis } from "../runtime/redis.ts";
import { heartbeat } from "../runtime/workers.ts";
import { failureReason } from "../modules/notifications/delivery.ts";
import { deliveryClaim } from "../engine/reliability.ts";
import { onShutdown, poll } from "../runtime/lifecycle.ts";
import { log } from "../runtime/log.ts";
import { transport } from "../config/mail.ts";
import { sendReports } from "../modules/reports/reports.service.ts";
import { connection } from "../config/environment.ts";
import { prisma } from "../database/prisma.ts";
import { schema } from "@pulse/shared/monitor";
import { Queue, Worker } from "bullmq";
import { dispatch } from "../modules/notifications/channels.ts";

const name = "pulse-delivery";
const queue = new Queue(name, { connection });
async function mail(id: bigint) {
  const pending = await prisma.mailJob.findUnique({
    where: { id, attempts: { lt: 5 } },
    select: { attempts: true },
  });
  if (pending?.attempts == null) return;
  const claim = await prisma.mailJob.updateMany(
    deliveryClaim(id, pending.attempts, Date.now()),
  );
  if (!claim.count) return;
  type Delivery = {
    email: string;
    mid: number;
    ts: bigint;
    topic: string;
    config: {
      title: string;
      slug: string;
      components: { mid: number; label: string }[];
    };
  };
  const [job] = await prisma.$queryRaw<
    Delivery[]
  >`SELECT j.mid,j.ts,j.topic,u.email,p.config FROM mail_jobs j JOIN users u ON u.id=j.uid JOIN subscriptions s ON s.uid=j.uid AND s.page_id=j.page_id JOIN status_pages p ON p.id=j.page_id WHERE j.id=${id} AND p.published=1`;

  const component = job?.config.components.find(
    (c: { mid: number }) => c.mid === job.mid,
  );
  if (component) {
    const subject =
      job.config.title + " · " + component.label + " · " + job.topic;
    await dispatch(
      "Email",
      job.email,
      subject,
      subject +
        " at " +
        new Date(Number(job.ts)).toISOString() +
        "\nManage your subscription at /status/" +
        job.config.slug,
      "subscriber-" + id + "-" + job.ts,
    );
  }
  await prisma.mailJob.deleteMany({ where: { id } });
}
const worker = new Worker(
  name,
  async ({ data }) => {
    const id = BigInt(data.id);
    if (data.subscriber) return mail(id);
    const job = await prisma.alert.findFirst({
      where: {
        id,
        sent: null,
        channel: "Email",
        next_try: { lte: Date.now() },
        attempts: { lt: 5 },
      },
      include: {
        monitors: {
          select: {
            url: true,
            status: true,
            settings: true,
            users: { select: { email: true } },
          },
        },
      },
    });
    if (!job?.monitors?.users || !job.monitors.url) return;
    const settings = schema.parse(job.monitors.settings ?? {});
    if (
      job.event_name === "Still down" &&
      (job.monitors.status !== "Down" ||
        !settings.alerts ||
        !(await prisma.incident.findFirst({
          where: { mid: job.mid, manual: false, opened: job.ts, closed: null },
        })))
    ) {
      await prisma.alert.deleteMany({ where: { id } });
      return;
    }
    if (job.attempts == null) return;
    const claimData = deliveryClaim(id, job.attempts, Date.now());
    const attempt = job.attempts + 1;
    if (attempt === 5) claimData.data.next_try = Date.now() + 120000;
    const claim = await prisma.alert.updateMany({
      data: { ...claimData.data, last_error: null },
      where: { ...claimData.where, sent: null },
    });
    if (!claim.count) return;
    const host = settings.name || new URL(job.monitors.url).hostname;

    try {
      const subject = "Pulse · " + host + " · " + job.event_name;
      await dispatch(
        job.channel ?? "Email",
        job.monitors.users.email,
        subject,
        subject +
          " at " +
          new Date(Number(job.ts)).toISOString() +
          "\n" +
          job.detail,
        "alert-" + id + "-" + job.ts,
      );
    } catch (error) {
      await prisma.alert.updateMany({
        where: {
          id,
          sent: null,
          attempts: attempt,
          next_try: claimData.data.next_try,
        },
        data: {
          last_error: failureReason(error),
          ...(attempt === 5 ? { next_try: 0 } : {}),
        },
      });
      throw error;
    }
    await prisma.alert.update({
      where: { id },
      data: { sent: Date.now(), last_error: null },
    });
  },
  { connection, concurrency: 4 },
);
worker.on("failed", (job) => log.error({ jobId: job?.id }, "Delivery failed"));
worker.on("error", () => log.error("Delivery worker error"));
queue.on("error", () => log.error("Delivery queue error"));
async function schedule() {
  for (const { id } of await prisma.mailJob.findMany({
    where: { next_try: { lte: Date.now() }, attempts: { lt: 5 } },
    take: 100,
    select: { id: true },
  }))
    await queue.add(
      "subscriber",
      { id: String(id), subscriber: true },
      { jobId: "mail-" + id, removeOnComplete: true, removeOnFail: true },
    );
  const list = await prisma.$queryRaw<
    { id: bigint }[]
  >`SELECT a.id FROM alerts a WHERE a.channel='Email' AND a.sent IS NULL AND a.attempts<5 AND a.next_try<=${Date.now()} AND NOT EXISTS(SELECT 1 FROM alerts b WHERE b.mid=a.mid AND b.channel=a.channel AND b.sent IS NULL AND b.attempts<5 AND b.id<a.id AND b.event_name<>'Still down') ORDER BY a.id LIMIT 100`;

  for (const { id } of list)
    await queue.add(
      "deliver",
      { id: String(id) },
      { jobId: "alert-" + id, removeOnComplete: true, removeOnFail: true },
    );
}
const stop = poll("alert queue", 2000, async () => {
  await schedule();
  if (worker.isRunning() && !worker.isPaused())
    await heartbeat("notifications");
});
const stopReports = poll("scheduled reports", 60000, sendReports);
onShutdown("notifications", async () => {
  await Promise.all([stop(), stopReports(), worker.close()]);
  await queue.close();
  transport.close();
  redis.disconnect();
  await prisma.$disconnect();
});
