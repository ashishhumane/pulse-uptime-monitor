import assert from "node:assert/strict";
import { prisma } from "../../src/database/prisma.ts";
import { cleanup } from "../fixtures.ts";
assert.equal(process.env.SMTP_HOST, "127.0.0.1");
assert.equal(process.env.SMTP_PORT, "1025");
const emails: string[] = [];
let cookie = "";
async function api(
  path: string,
  status: number,
  body?: object,
  method = body ? "POST" : "GET",
) {
  const r = await fetch("http://127.0.0.1:5173/api/" + path, {
    method,
    headers: { cookie, "X-Uptime": "1", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(r.status, status, path + " " + r.status);
  if (r.headers.has("set-cookie"))
    cookie = r.headers.get("set-cookie")!.split(";")[0];
  return r;
}
try {
  await api("monitors", 401);
  let id = 0;
  for (let n = 0; n < 2; n++) {
    const email = crypto.randomUUID() + "@example.test",
      password = crypto.randomUUID();
    emails.push(email);
    const { challenge } = await (
      await api("auth/register", 202, { email, password })
    ).json();
    await api("auth/login", 401, { email, password });
    const inbox = "http://127.0.0.1:8025/api/v1/";
    const msg = (await (await fetch(inbox + "messages")).json()).messages.find(
      (m: any) => m.To[0].Address === email,
    );
    const code = (
      await (await fetch(inbox + "message/" + msg.ID)).json()
    ).Text.match(/\d{6}/)[0];
    await api("auth/verify", 400, { challenge, code: "000000" });
    await api("auth/verify", 204, { challenge, code });
    await api("auth/verify", 400, { challenge, code });
    await api("auth/logout", 204, {});
    await api("auth/login", 204, { email, password });
    assert.deepEqual(await (await api("monitors", 200)).json(), []);
    if (n) {
      await api("monitors/" + id + "/analytics?days=7", 404);
      await api("monitors/" + id, 404, {}, "PATCH");
      await api("monitors/" + id, 404, {}, "DELETE");
    }
    await api("monitors", 201, { url: "https://example.com", period: 300 });
    id = (await (await api("monitors", 200)).json())[0].id;
    if (!n) {
      assert.deepEqual(await (await api("channels", 200)).json(), ["Email"]);
      await api("alerts/test", 400, {mid:id,channel:"Slack"});
      const until = async (test: () => Promise<boolean>) => {
        for (let i = 0; i < 30; i++) {
          if (await test()) return;
          await new Promise((r) => setTimeout(r, 1000));
        }
        throw Error("Timed out waiting for check or notification");
      };
      for (const [expected, failures] of [
        [418, 1],
        [418, 2],
        [200, 0],
      ]) {
        await api(
          "monitors/" + id,
          204,
          {
            url: "https://example.com",
            period: 300,
            settings: { expected, alerts: true, keyword: "Example" },
          },
          "PUT",
        );
        await until(
          async () =>
            (await (await api("monitors", 200)).json())[0].failures ===
            failures,
        );
      }
      await until(
        async () =>
          (await (await api("summary", 200)).json()).alerts.filter(
            (a: any) => a.sent,
          ).length === 2,
      );
      const messages = (
        await (await fetch(inbox + "messages")).json()
      ).messages.filter((m: any) => m.To[0].Address === email);
      for (const event of ["Down", "Recovered"])
        assert(messages.some((m: any) => m.Subject.endsWith(event)));
      console.log("Passed alert delivery");
    }
    await api("auth/logout", 204, {});
    await api("monitors", 401);
  }
  console.log("Passed OTP, session, password, isolation");
} finally {
  for (const email of emails) await cleanup(email);
  await prisma.$disconnect();
}

