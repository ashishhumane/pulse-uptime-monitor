import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { healthRoutes } from "../../src/runtime/health.ts";
import { errors, requestLog } from "../../src/runtime/log.ts";
import {
  onceAsync,
  poll,
  background,
  drainBackground,
} from "../../src/runtime/lifecycle.ts";

async function exercise(
  app: express.Express,
  run: (url: string) => Promise<void>,
) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert(address && typeof address !== "string");
    await run("http://127.0.0.1:" + address.port);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
test("liveness is independent, readiness fails closed and recovers", async () => {
  let queries = 0,
    available = false;
  const app = express();
  app.use(
    healthRoutes(
      async () => {
        queries++;
      },
      async () => {
        if (!available) throw Error("private details");
      },
    ),
  );
  await exercise(app, async (url) => {
    const live = await fetch(url + "/api/health");
    assert.equal(live.status, 200);
    assert.equal(queries, 0);
    const failed = await fetch(url + "/api/ready");
    assert.equal(failed.status, 503);
    assert.deepEqual(await failed.json(), {
      status: "unavailable",
      checks: { mysql: true, redis: false },
    });
    available = true;
    const restored = await fetch(url + "/api/ready");
    assert.equal(restored.status, 200);
    assert.equal(restored.headers.get("cache-control"), "no-store");
  });
});
test("stalled health checks time out and reuse the pending query", async () => {
  let calls = 0;
  const app = express();
  app.use(
    healthRoutes(
      () => {
        calls++;
        return new Promise(() => {});
      },
      async () => true,
      20,
    ),
  );
  await exercise(app, async (url) => {
    for (let i = 0; i < 2; i++)
      assert.equal((await fetch(url + "/api/ready")).status, 503);
    assert.equal(calls, 1);
  });
});
test("malformed JSON and unexpected failures are safe and traceable", async () => {
  const app = express();
  app.use(requestLog, express.json());
  app.post("/example", () => {
    throw Error("private details");
  });
  app.use(errors);
  await exercise(app, async (url) => {
    for (const [body, status] of [
      ["{", 400],
      ["{}", 500],
    ] as const) {
      const r = await fetch(url + "/example", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
      assert.equal(r.status, status);
      assert.match(r.headers.get("x-request-id") || "", /^[0-9a-f-]{36}$/);
      assert.doesNotMatch(await r.text(), /private details|stack/i);
    }
  });
});
test("shutdown drains active work once and cancels future polls", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  let polls = 0,
    closes = 0,
    done = false;
  const stop = poll("test", 1, async () => {
    polls++;
    await gate;
  });
  background(
    "test",
    gate.then(() => {
      done = true;
    }),
  );
  const shutdown = onceAsync(async () => {
    await stop();
    await drainBackground();
    closes++;
  });
  const first = shutdown();
  assert.equal(first, shutdown());
  await sleep(10);
  assert.equal(closes, 0);
  release();
  await first;
  await sleep(10);
  assert.equal(polls, 1);
  assert.equal(closes, 1);
  assert(done);
});
