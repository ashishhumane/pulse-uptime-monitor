import { apiHeaders } from "./middleware/security.ts";
import { workerHealth } from "./runtime/workers.ts";
import { requestLog, errors } from "./runtime/log.ts";
import { healthRoutes } from "./runtime/health.ts";
import { checkMysql, checkRedis } from "./runtime/dependencies.ts";
import express from "express";
import { requestPolicy } from "./middleware/request-policy.ts";
import { auth } from "./modules/auth/auth.routes.ts";
import { billing, webhook } from "./modules/billing/billing.routes.ts";
import {
  pages,
  published,
} from "./modules/status-pages/status-pages.routes.ts";
import { reports } from "./modules/reports/reports.routes.ts";
import { incidents } from "./modules/incidents/incidents.routes.ts";
import {
  heartbeat,
  heartbeatTokens,
} from "./modules/monitors/heartbeat.routes.ts";
import { monitors } from "./modules/monitors/monitors.routes.ts";
import { notifications } from "./modules/notifications/notifications.routes.ts";
import { analytics } from "./modules/analytics/analytics.routes.ts";
export const app = express();
if (process.env.TRUST_PROXY === "loopback") app.set("trust proxy", "loopback");
if (process.env.TRUST_PROXY === "one-hop") app.set("trust proxy", 1);
app.use(requestLog, apiHeaders(process.env.NODE_ENV === "production"));
// Prisma returns MySQL BIGINT values as bigint. Keep millisecond timestamps numeric.
app.set("json replacer", (_key: string, v: unknown) =>
  typeof v === "bigint"
    ? Number.isSafeInteger(Number(v))
      ? Number(v)
      : v.toString()
    : v,
);
// Stripe verifies the original request bytes before JSON parsing.
app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  webhook,
);
app.use(requestPolicy, express.json());
app.use(healthRoutes(checkMysql, checkRedis));
app.get("/api/health/workers", async (_, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const result = await workerHealth();
    res.status(result.ready ? 200 : 503).json(result);
  } catch {
    res.status(503).json({ ready: false, reason: "Redis unavailable" });
  }
});
app.use("/api", heartbeat);
app.use("/api/public", published);
// The auth router also guards every subsequent account route.
app.use("/api", auth);
app.use("/api/billing", billing);
app.use("/api/pages", pages);
app.use("/api/reports", reports);
app.use("/api/incidents", incidents);
app.use("/api", notifications, heartbeatTokens, monitors, analytics);

app.use(errors);
