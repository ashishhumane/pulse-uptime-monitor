import { Router } from "express";

type Probe = () => Promise<unknown>;
function bounded(check: Probe, timeoutMs: number) {
  let active: Promise<boolean> | undefined;
  return async () => {
    // Reuse a pending query so repeated probes cannot exhaust the connection pool.
    active ??= Promise.resolve()
      .then(check)
      .then(
        () => true,
        () => false,
      )
      .finally(() => {
        active = undefined;
      });
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        active,
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
}
export function healthRoutes(mysql: Probe, redis: Probe, timeoutMs = 2000) {
  const router = Router();
  const db = bounded(mysql, timeoutMs),
    queue = bounded(redis, timeoutMs);
  router.get("/api/health", (_, res) => {
    res.set("Cache-Control", "no-store").json({ status: "ok" });
  });
  router.get("/api/ready", async (_, res) => {
    const [mysql, redis] = await Promise.all([db(), queue()]);
    const ready = mysql && redis;
    res
      .set("Cache-Control", "no-store")
      .status(ready ? 200 : 503)
      .json({
        status: ready ? "ready" : "unavailable",
        checks: { mysql, redis },
      });
  });
  return router;
}
