import { test } from "node:test";
import assert from "node:assert/strict";
import { validateEnvironment } from "../../src/config/validate.ts";
const prod = {
  NODE_ENV: "production",
  MYSQL_PASSWORD: "test",
  REDIS_PASSWORD: "test",
  OTP_SECRET: "a".repeat(36),
  SMTP_HOST: "mail.example.org",
  SMTP_FROM: "test@example.org",
  PUBLIC_ORIGIN: "https://pulse.example.org",
};
test("production accepts a canonical HTTPS origin and paired OAuth settings", () => {
  assert.equal(
    validateEnvironment({
      ...prod,
      GOOGLE_CLIENT_ID: "id",
      GOOGLE_CLIENT_SECRET: "secret",
    }),
    prod.PUBLIC_ORIGIN,
  );
  assert.equal(
    validateEnvironment({ ...prod, TRUST_PROXY: "one-hop" }),
    prod.PUBLIC_ORIGIN,
  );
  assert.equal(validateEnvironment({}), "http://127.0.0.1:5173");
});
test("startup rejects missing dependencies, malformed origins and partial credentials without printing their values", () => {
  for (const bad of [
    { REDIS_PASSWORD: "" },
    { MYSQL_PASSWORD: "" },
    { SMTP_HOST: "" },
    { PUBLIC_ORIGIN: "http://pulse.example.org" },
    { PUBLIC_ORIGIN: "https://pulse.example.org/path" },
    { GOOGLE_CLIENT_SECRET: "private-value" },
    { SMTP_PASSWORD: "private-value" },
    { REDIS_PORT: "65536" },
    { SMTP_PORT: "01025" },
    { TRUST_PROXY: "true" },
    { OTP_SECRET: "short" },
  ]) {
    assert.throws(
      () => validateEnvironment({ ...prod, ...bad }),
      (e: Error) =>
        !e.message.includes("private-value") &&
        e.message.includes(Object.keys(bad)[0]),
    );
  }
});
