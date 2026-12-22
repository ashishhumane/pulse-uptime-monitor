import { Redis } from "ioredis";
import { connection } from "../config/environment.ts";
import { prisma } from "../database/prisma.ts";

export async function checkMysql() {
  // Check access to an application table, including migration readiness.
  await prisma.monitor.findFirst({ select: { id: true } });
}
export async function checkRedis() {
  const redis = new Redis({
    ...connection,
    lazyConnect: true,
    connectTimeout: 1000,
    commandTimeout: 1200,
    retryStrategy: () => null,
    maxRetriesPerRequest: 0,
  });
  redis.on("error", () => {}); // The failed command is handled by the readiness route.
  try {
    await redis.connect();
    if ((await redis.ping()) !== "PONG")
      throw Error("Unexpected ping response");
  } finally {
    redis.disconnect();
  }
}
