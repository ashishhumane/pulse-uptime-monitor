import { failedJobs, retryFailure } from "./engine/failed-jobs.ts";
import { redis } from "./runtime/redis.ts";
import { prisma } from "./database/prisma.ts";
const [action, type, id, ...extra] = process.argv.slice(2);
try {
  if (action === "list" && !type)
    console.log(
      JSON.stringify(
        await failedJobs(),
        (_, v) => (typeof v === "bigint" ? String(v) : v),
        2,
      ),
    );
  else if (
    action === "retry" &&
    id &&
    !extra.length &&
    ["alert", "subscriber", "check"].includes(type)
  ) {
    if (await retryFailure(type, id)) console.log("Scheduled for retry.");
    else {
      console.error("Unknown, stale or ineligible job.");
      process.exitCode = 2;
    }
  } else {
    console.error("Use jobs list or jobs retry <check|alert|subscriber> <id>");
    process.exitCode = 2;
  }
} catch {
  console.error(
    "Could not complete job operation. Check database and Redis connectivity.",
  );
  process.exitCode = 1;
} finally {
  redis.disconnect();
  await prisma.$disconnect();
}
