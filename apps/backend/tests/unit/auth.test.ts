import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { emailLimit, normalizeEmail } from "../../src/modules/auth/limits.ts";
import { createSession } from "../../src/modules/auth/session.service.ts";

test("email throttles normalize addresses, isolate accounts and ignore successful logins", async () => {
  assert.equal(normalizeEmail(["a@example.org"]), "");
  const app = express();
  app.use(express.json());
  app.post("/login", emailLimit(2, 60000, true), (req, res) =>
    res.sendStatus(req.body.success ? 204 : 401),
  );
  app.post("/forgot", emailLimit(1, 60000), (_, res) => res.sendStatus(202));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const addr = server.address();
    assert(addr && typeof addr !== "string");
    const send = async (
      email = "a@example.org",
      success = false,
      path = "/login",
    ) => {
      const response = await fetch("http://127.0.0.1:" + addr.port + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, success }),
      });
      await response.text();
      return response;
    };
    assert.equal((await send(undefined, true)).status, 204);
    assert.equal((await send()).status, 401);
    assert.equal((await send(" A@example.ORG ")).status, 401);
    const blocked = await send();
    assert.equal(blocked.status, 429);
    assert.ok(blocked.headers.get("Retry-After"));
    assert.equal((await send("b@example.org")).status, 401);
    assert.equal((await send(undefined, false, "/forgot")).status, 202);
    assert.equal((await send(undefined, false, "/forgot")).status, 429);
  } finally {
    server.close();
  }
});

const data = { uid: 1, token: "new", expires: 123, device: "test" };
function transaction() {
  const changes: unknown[] = [];
  const tx = {
    $queryRaw: async () => [{ password_hash: "updated" }],
    session: {
      deleteMany: async (args: unknown) => changes.push(args),
      findMany: async ({
        where,
        skip,
      }: {
        where: { uid: number };
        skip: number;
      }) => {
        assert.equal(where.uid, 1);
        assert.equal(skip, 4);
        return [{ token: "oldest" }];
      },
      create: async (args: unknown) => changes.push(args),
    },
  } as unknown as Parameters<typeof createSession>[0];
  return { tx, changes };
}
test("a stale password cannot mint a session after reset", async () => {
  const { tx, changes } = transaction();
  assert.equal(await createSession(tx, data, "previous", "stale"), false);
  assert.deepEqual(changes, []);
});
test("sign-in rotates the browser token and removes excess sessions for this account", async () => {
  const { tx, changes } = transaction();
  assert.equal(await createSession(tx, data, "previous", "updated"), true);
  assert.deepEqual(changes, [
    { where: { token: "previous" } },
    { where: { uid: 1, token: { in: ["oldest"] } } },
    { data },
  ]);
});
