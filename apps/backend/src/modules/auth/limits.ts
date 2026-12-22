import { rateLimit, type Store } from "express-rate-limit";
import { createHash } from "node:crypto";

export function normalizeEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 &&
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)
    ? email
    : "";
}

export function emailLimit(
  limit: number,
  windowMs: number,
  failuresOnly = false,
  store?: Store,
) {
  return rateLimit({
    windowMs,
    store,
    limit,
    skipSuccessfulRequests: failuresOnly,
    keyGenerator: (req) =>
      createHash("sha256")
        .update(normalizeEmail(req.body?.email))
        .digest("hex"),
    skip: (req) => !normalizeEmail(req.body?.email),
    legacyHeaders: false,
    standardHeaders: "draft-7",
    message: "Too many attempts for this email. Please try again later.",
  });
}
