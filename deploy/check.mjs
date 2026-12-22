import assert from "node:assert/strict";
import { request } from "node:https";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

// Only test the isolated Compose stack. Verify its certificate and hostname.
const ca = readFileSync(".release-test/tls/fullchain.pem");
function get(path) {
  return new Promise((resolve, reject) => {
    const req = request(
      { hostname: "localhost", family: 4, ca, path, timeout: 5000 },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () =>
          resolve({ status: res.statusCode, headers: res.headers, text }),
        );
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("Timeout")));
    req.on("error", reject);
    req.end();
  });
}
const redirect = await fetch("http://localhost/login", {
  headers: { host: "localhost" },
  redirect: "manual",
});
assert.equal(redirect.status, 308);
assert.equal(redirect.headers.get("location"), "https://localhost/login");
const login = await get("/login");
assert.equal(login.status, 200);
assert.match(login.headers["strict-transport-security"], /max-age=/);
assert.match(
  login.headers["content-security-policy"],
  /frame-ancestors 'none'/,
);
const asset = login.text.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
assert(asset);
assert.equal((await get(asset)).status, 200);
assert.equal((await get("/assets/missing.js")).status, 404);
assert.equal((await get("/status/demo")).text, login.text);
assert.equal((await get("/api/monitors")).status, 401);
const ready = await get("/api/ready");
assert.equal(ready.status, 200);
assert.deepEqual(JSON.parse(ready.text).checks, { mysql: true, redis: true });
for (let attempt = 0; attempt < 15; attempt++) {
  const r = await get("/api/health/workers");
  if (r.status === 200 && JSON.parse(r.text).ready) break;
  assert(attempt < 14, "Workers did not report ready");
  await sleep(2000);
}
console.log(
  "HTTPS, redirect, frontend assets, routing, auth, database, Redis and workers passed",
);
