import pino from "pino";
import { randomUUID } from "node:crypto";
import type { RequestHandler, ErrorRequestHandler } from "express";

export const log = pino({
  name: "pulse",
  level: process.env.LOG_LEVEL || "info",
});
export const requestLog: RequestHandler = (req, res, next) => {
  const requestId = randomUUID();
  const start = performance.now();
  res.locals.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  res.once("finish", () => {
    // Never log raw URLs, query strings, credentials, bodies or cookies.
    const route = req.route?.path ?? "unmatched";
    if (
      res.statusCode < 400 &&
      ["/api/health", "/api/ready", "/api/health/workers"].includes(route)
    )
      return;
    log.info(
      {
        requestId,
        method: req.method,
        route,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - start),
      },
      "Request finished",
    );
  });
  next();
};
export const errors: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.name === "ThrottleUnavailable") {
    res
      .status(503)
      .send("Request limits temporarily unavailable. Try again shortly.");
    return;
  }
  const status =
    err?.type === "entity.parse.failed"
      ? 400
      : err?.type === "entity.too.large"
        ? 413
        : 500;
  const requestId = res.locals.requestId;
  if (status === 500)
    log.error(
      { requestId, kind: err instanceof Error ? err.name : "Unknown" },
      "Request failed",
    );
  res
    .status(status)
    .send(
      status === 400
        ? "Invalid JSON"
        : status === 413
          ? "Request too large"
          : "Internal server error",
    );
};
