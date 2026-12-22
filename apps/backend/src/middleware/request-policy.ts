import { origin } from "../config/environment.ts";
const hosts =
  process.env.NODE_ENV === "production"
    ? [new URL(origin).hostname]
    : ["127.0.0.1", "localhost", new URL(origin).hostname];
import type { RequestHandler } from "express";
export const requestPolicy: RequestHandler = (req, res, next) => {
  if (
    !hosts.includes(req.hostname) ||
    (req.method !== "GET" && req.get("X-Uptime") !== "1")
  )
    return res.sendStatus(403);
  next();
};
