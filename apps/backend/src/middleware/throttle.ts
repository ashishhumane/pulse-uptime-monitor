import { RedisStore, type RedisReply } from "rate-limit-redis";
import { redis } from "../runtime/redis.ts";
export function limitStore(scope: string, client = redis) {
  const store = new RedisStore({
    prefix: "pulse:limits:" + scope + ":",
    sendCommand: (command, ...args) =>
      client.call(command, ...args) as Promise<RedisReply>,
  });
  const increment = store.increment.bind(store);
  store.increment = async (key) => {
    try {
      return await increment(key);
    } catch {
      const error = new Error("Unable to verify rate limit");
      error.name = "ThrottleUnavailable";
      throw error;
    }
  };
  return store;
}
