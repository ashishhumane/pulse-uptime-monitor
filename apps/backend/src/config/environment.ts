import { validateEnvironment } from "./validate.ts";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
dotenv.config({
  path: fileURLToPath(new URL("../../../../.env", import.meta.url)),
  quiet: true,
});
export const origin = validateEnvironment(process.env);
export const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: Number(process.env.REDIS_PORT || 6380),
  password: process.env.REDIS_PASSWORD || undefined,
};
export const regions = (process.env.CHECK_REGIONS || "local")
  .split(",")
  .map((s) => s.trim());
export const region = process.env.CHECK_REGION || "local";
if (
  !regions.includes(region) ||
  regions.some((s) => !/^[a-z0-9-]{1,30}$/.test(s))
)
  throw Error("Invalid CHECK_REGIONS or CHECK_REGION");
