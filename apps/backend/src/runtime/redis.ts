import { Redis } from "ioredis";
import { connection } from "../config/environment.ts";
import { log } from "./log.ts";
export function runtimeRedis() {
  const client = new Redis({
    ...connection,
    lazyConnect: true,
    connectTimeout: 1200,
    commandTimeout: 1500,
    maxRetriesPerRequest: 1,
    autoResendUnfulfilledCommands: false,
  });
  client.on("error", () => log.warn("Runtime Redis unavailable"));
  return client;
}
export const redis = runtimeRedis();
