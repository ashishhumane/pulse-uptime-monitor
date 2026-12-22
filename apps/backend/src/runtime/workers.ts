import type { Redis } from "ioredis";
import { regions } from "../config/environment.ts";
import { redis } from "./redis.ts";
const key = (service: string) => "pulse:workers:" + service;
export const workerNames = [
  ...regions.map((r) => "monitor-" + r),
  "notifications",
];
export async function heartbeat(service: string, client: Redis = redis) {
  await client.set(key(service), "alive", "EX", 30);
}
export async function workerHealth(names = workerNames, client: Redis = redis) {
  const states = await client.mget(...names.map(key));
  const missing = names.filter((_, i) => states[i] !== "alive");
  return { ready: !missing.length, missing };
}
