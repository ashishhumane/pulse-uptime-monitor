import test from "node:test";
import assert from "node:assert/strict";
import { allowed, target } from "../../src/engine/checkers/http.ts";
test("restrict protocols and ports", () => {
  assert.throws(() => target("file:///x"));
  assert.throws(() => target("http://example.com:8080"));
  assert.equal(target("https://example.com/#a").href, "https://example.com/");
});
test("only public destinations", () => {
  for (const addr of ["::1", "127.0.0.1", "::ffff:10.0.0.1", "169.254.1.1"])
    assert.equal(allowed(addr), false);
  assert.ok(allowed("1.1.1.1"));
});
import {
  defaults,
  schema,
  maintenanceEnd,
  transition,
} from "@pulse/shared/monitor";
import { matchesJSON } from "../../src/engine/checkers/network.ts";
test("daily and weekly recurring windows are end exclusive", () => {
  const w = { ...defaults, start: 100, end: 300 };
  for (const repeat of ["Once", "Daily", "Weekly"] as const) {
    const o = { ...w, repeat };
    assert.equal(maintenanceEnd(o, 99), 0);
    assert.equal(maintenanceEnd(o, 100), 300);
    assert.equal(maintenanceEnd(o, 300), 0);
    assert.equal(
      maintenanceEnd(o, 86400100),
      repeat === "Daily" ? 86400300 : 0,
    );
    assert.equal(
      maintenanceEnd(o, 604800100),
      repeat === "Once" ? 0 : 604800300,
    );
  }
  assert(!schema.safeParse({ ...w, end: 86400100, repeat: "Daily" }).success);
});
test("degradation, downtime and recovery", () => {
  assert.equal(transition("Up", 0, true, 300, 200).status, "Degraded");
  assert.equal(transition("Degraded", 0, false, 300, 200).status, "Degraded");
  assert.equal(transition("Degraded", 1, false, 300, 200).status, "Down");
  assert.equal(transition("Down", 2, true, 200, 200).status, "Up");
});
test("JSON rules use typed values and own properties", () => {
  assert(matchesJSON('{"data":[{"ok":true}]}', "data.0.ok", "true"));
  assert(!matchesJSON('{"ok":true}', "ok", '"true"'));
  assert(!matchesJSON("{}", "constructor", "null"));
  assert(!schema.safeParse({ method: "POST", payload: "invalid" }).success);
  assert(
    schema.safeParse({ method: "POST", payload: '{"test":true}' }).success,
  );
});
import {
  channels,
  dispatch,
} from "../../src/modules/notifications/channels.ts";
test("email is the only active channel even with external credentials", async (t) => {
  const owner = "owner@example.test";
  const vars = {
    ALERT_OWNER: owner,
    SLACK_URL: "https://slack.test/notify",
    TEAMS_URL: "https://teams.test/notify",
    DISCORD_URL: "https://discord.test/notify",
    WEBHOOK_URL: "https://webhook.test/notify",
    TELEGRAM_BOT_TOKEN: "fake",
    TELEGRAM_CHAT_ID: "123",
    TWILIO_SID: "abc",
    TWILIO_TOKEN: "xyz",
    TWILIO_FROM: "100",
    TWILIO_TO: "200",
  };
  const prior = { ...process.env };
  Object.assign(process.env, vars);
  t.after(() => {
    for (const k of Object.keys(vars)) {
      if (prior[k] === undefined) delete process.env[k];
      else process.env[k] = prior[k];
    }
  });
  const calls = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, opts: RequestInit) => {
      assert.equal(opts.redirect, "error");
      assert.equal(opts.method, "POST");
      assert(String(opts.body).includes("Down"));
      assert(url.startsWith("https://"));
      return new Response(null, { status: 204 });
    },
  );
  for (const channel of [
    "Discord",
    "Slack",
    "Teams",
    "Webhook",
    "Telegram",
    "SMS",
  ]) {
    await assert.rejects(dispatch(channel, owner, "Test", "Down"));
    await assert.rejects(
      dispatch(channel, "other@example.test", "Test", "Down"),
    );
  }
  assert.deepEqual(channels(), ["Email"]);
  assert.equal(calls.mock.callCount(), 0);
});

import {
  retryProbe,
  statusNotice,
  deliveryClaim,
} from "../../src/engine/reliability.ts";

test("probe retries back off and stop immediately on success", async () => {
  for (const succeedAt of [1, 3, 5]) {
    let calls = 0;
    const delays: number[] = [];
    const result = await retryProbe(
      async () => ({ ok: ++calls === succeedAt }),
      3,
      async (ms) => delays.push(ms),
    );
    assert.equal(calls, Math.min(4, succeedAt));
    assert.equal(result.ok, succeedAt <= 4);
    assert.deepEqual(delays, [1000, 2000, 4000].slice(0, calls - 1));
  }
});
test("a slow recovery produces one email notice with latency", () => {
  assert.deepEqual(schema.parse({ channels: ["Email", "Email"] }).channels, [
    "Email",
  ]);
  assert.deepEqual(statusNotice("Down", "Degraded", 1100), {
    event: "Recovered",
    detail: "Degraded · 1100 ms response",
  });
  assert.equal(statusNotice("Down", "Down", 0), undefined);
  assert.equal(statusNotice("Up", "Degraded", 999)?.event, "Degraded");
  assert.equal(statusNotice("Degraded", "Up", 20)?.event, "Latency recovered");
});
test("email claims require the observed attempt and a due row", () => {
  for (const [attempt, minutes] of [2, 4, 8, 16].entries()) {
    const claim = deliveryClaim(2n, attempt, 123);
    assert.deepEqual(claim.where, {
      id: 2n,
      attempts: attempt,
      next_try: { lte: 123 },
    });
    assert.equal(claim.data.next_try, 123 + minutes * 60000);
    assert.equal(claim.data.attempts.increment, 1);
  }
});

import {
  pruneProbes,
  retentionDays,
  batchSize,
} from "../../src/engine/retention.ts";
test("retention accepts only whole days from 30 to 365", () => {
  for (const value of ["29", "366", "30.5", "invalid"])
    assert.throws(() => retentionDays(value));
  assert.equal(retentionDays("30"), 30);
  assert.equal(retentionDays("365"), 365);
});
test("cleanup uses a fixed cutoff and stops after a partial batch", async () => {
  const cutoffs: number[] = [];
  const count = await pruneProbes(
    30,
    async (cutoff) => {
      cutoffs.push(cutoff);
      return cutoffs.length === 1 ? batchSize : 2;
    },
    30 * 86400000 + 42,
  );
  assert.deepEqual(cutoffs, [42, 42]);
  assert.equal(count, batchSize + 2);
});
test("cleanup yields after ten full batches even with a backlog", async () => {
  assert.equal(await pruneProbes(30, async () => batchSize), 10 * batchSize);
});

import { emailHtml } from "../../src/modules/notifications/email.ts";
import {
  failureReason,
  deliveryState,
} from "../../src/modules/notifications/delivery.ts";

test("email templates escape monitor content and render codes", () => {
  const html = emailHtml(
    "<img src=x>",
    "a & b\n<script>alert(1)</script>",
    "123456",
  );
  assert(!html.includes("<img"));
  assert(!html.includes("<script"));
  assert(html.includes("a &amp; b<br>"));
  assert(html.includes("123456"));
});
test("SMTP errors expose only safe categories", () => {
  assert.equal(
    failureReason({ code: "EAUTH", message: "secret" }),
    "SMTP authentication failed",
  );
  assert.equal(failureReason(new Error("secret")), "Email delivery failed");
});
test("a final in-flight send cannot be retried until its lease expires", () => {
  const job = {
    sent: null,
    channel: "Email",
    attempts: 5,
    next_try: 100n,
    last_error: null,
  };
  assert.equal(deliveryState(job, 99), "Sending");
  assert.equal(deliveryState(job, 100), "Failed");
  assert.equal(deliveryState({ ...job, sent: 98n }, 100), "Sent");
  assert.equal(
    deliveryState({ ...job, attempts: 2, last_error: "Timeout" }, 99),
    "Retry scheduled",
  );
  assert.equal(deliveryState({ ...job, attempts: 0 }, 99), "Scheduled");
  assert.equal(deliveryState({ ...job, attempts: 0 }, 100), "Queued");
});
