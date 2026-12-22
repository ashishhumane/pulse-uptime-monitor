import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { apiHeaders, sessionCookie } from "../../src/middleware/security.ts";
import { requestPolicy } from "../../src/middleware/request-policy.ts";

for (const production of [false, true]) {
  test(
    "API headers and session cookie in " +
      (production ? "production" : "development"),
    async () => {
      const app = express();
      app.use(apiHeaders(production), requestPolicy);
      app.get("/", (_, res) =>
        res
          .cookie("pulse", "example", sessionCookie(production))
          .json({ ok: true }),
      );
      app.post("/", (_, res) => res.sendStatus(204));
      const server = app.listen(0, "127.0.0.1");
      try {
        await once(server, "listening");
        const address = server.address();
        assert(address && typeof address !== "string");
        const url = "http://127.0.0.1:" + address.port;
        const { headers, status } = await fetch(url);
        assert.equal(status, 200);
        assert.equal(headers.has("x-powered-by"), false);
        assert.equal(headers.get("x-frame-options"), "DENY");
        assert.equal(headers.get("x-content-type-options"), "nosniff");
        assert.equal(headers.get("referrer-policy"), "no-referrer");
        assert.match(
          headers.get("content-security-policy") ?? "",
          /frame-ancestors 'none'/,
        );
        assert.equal(headers.has("strict-transport-security"), production);
        const cookie = headers.get("set-cookie") ?? "";
        assert.match(cookie, /HttpOnly/);
        assert.match(cookie, /SameSite=Lax/);
        assert.equal(cookie.includes("Secure"), production);
        assert.equal((await fetch(url, { method: "POST" })).status, 403);
        assert.equal(
          (await fetch(url, { method: "POST", headers: { "X-Uptime": "1" } }))
            .status,
          204,
        );
      } finally {
        server.close();
      }
    },
  );
}
