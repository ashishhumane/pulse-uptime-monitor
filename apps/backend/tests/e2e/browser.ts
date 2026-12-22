import { chromium } from "playwright-core";
import { prisma } from "../../src/database/prisma.ts";
import { cleanup } from "../fixtures.ts";
import assert from "node:assert/strict";
assert.equal(process.env.SMTP_HOST, "127.0.0.1");
const password = crypto.randomUUID();
const email = crypto.randomUUID() + "@example.test";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(18000);
  p.on("pageerror", (e) => console.error(e.message));
  p.on("console", (msg) => {
    if (msg.type() === "error") console.log(msg.text().slice(0, 100));
  });
  await p.goto("http://127.0.0.1:5173/");
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  await p.getByRole("link", { name: "Start monitoring" }).click();
  await p.locator("input[type=email]").fill(email);
  await p.locator("input[type=password]").fill(password);
  await click("Send verification code");
  const input = p.locator("[autocomplete=one-time-code]");
  await input.waitFor();
  const inbox = "http://127.0.0.1:8025/api/v1/";
  const message = (
    await (await fetch(inbox + "messages")).json()
  ).messages.find((m: any) => m.To[0].Address === email);
  await input.fill(
    (await (await fetch(inbox + "message/" + message.ID)).json()).Text.match(
      /\d{6}/,
    )[0],
  );
  await click("Verify and sign in");
  await click("New monitor");
  await p.locator("[name=url]").fill("https://example.com");
  await p.locator("[name=name]").fill("Demo");
  await click("Create monitor");
  await p.locator(".monitor").waitFor();
  await p.getByRole("searchbox").fill("none");
  await p.getByText("No matching monitors").waitFor();
  await p.getByRole("searchbox").fill("");
  await click("Dashboard");
  await p.locator(".recharts-wrapper").waitFor({ timeout: 20000 });
  for (const width of [1300, 390]) {
    await p.setViewportSize({ width, height: 800 });
    await p.waitForTimeout(450);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
  }
  await click("Menu");
  await click("Notifications");
  await p.getByText("Recent deliveries").waitFor();
  await click("Menu");
  await click("Monitors");
  await click("Demo");
  await p.getByText("Check history").waitFor();
  for (const name of ["7 days", "30 days", "24 hours"]) {
    await click(name);
    await p.getByText("Check history").waitFor();
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
  }
  await p.setViewportSize({ width: 1300, height: 880 });
  await click("Incidents");
  await p.getByText("Report incident", { exact: true }).click();
  await p.locator("[name=title]").fill("Demo incident");
  await click("Create incident");
  await p.getByText("Timeline and updates").click();
  await click("Acknowledge");
  await p.getByText("Major · Acknowledged").waitFor();
  await click("Resolve");
  await p.getByText("Major · Resolved").waitFor();
  await click("Reports");
  await p.getByText("Monitor comparison").waitFor();
  await click("Billing");
  await p.getByText("Billing is disabled.", { exact: false }).waitFor();
  await click("Status pages");
  const slug = "test-" + crypto.randomUUID();
  await p.locator("[name=title]").fill("Store");
  await p.locator("[name=slug]").fill(slug);
  await p.locator("[name^=show]").check();
  await p.getByPlaceholder("Public label").fill("Public demo");
  await p.locator("[name=published]").check();
  await click("Save page");
  await p.getByText("/status/" + slug).waitFor();
  const viewer = await browser.newPage();
  await viewer.goto("http://127.0.0.1:5173/status/" + slug);
  await viewer.getByText("Public demo").waitFor();
  await viewer.close();
  await click("Account");
  await p.getByLabel("Display name").fill("Demo user");
  await click("Save profile");
  await p.getByText("Profile saved.").waitFor();
  const other = await browser.newPage();
  await other.goto("http://127.0.0.1:5173/login");
  async function login(page: typeof p, pass: string) {
    await page.locator("input[type=email]").fill(email);
    await page.locator("input[type=password]").fill(pass);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("New monitor").waitFor();
  }
  await login(other, password);
  await p.reload();
  await click("Account");
  await click("Revoke");
  await click("Revoke session");
  await p.getByText("Session revoked.").waitFor();
  await other.reload();
  await other.getByRole("link", { name: "Sign in", exact: true }).click();
  await other.getByText("Forgot password?").waitFor();
  await other.close();
  const changed = crypto.randomUUID();
  await p.locator("[name=current]").fill(password);
  await p.locator("[name=password]").fill(changed);
  await click("Change password");
  await p.getByText("Password updated. Sign in again.").waitFor();
  await login(p, changed);
  await click("Sign out");
  await click("Forgot password?");
  await p.locator("input[type=email]").fill(email);
  await click("Send reset code");
  await input.waitFor();
  let reset;
  for (let i = 0; i < 20 && !reset; i++) {
    reset = (await (await fetch(inbox + "messages")).json()).messages.find(
      (m: any) => m.To[0].Address === email && m.Subject.startsWith("Reset"),
    );
    if (!reset) await p.waitForTimeout(300);
  }
  assert(reset);
  const next = crypto.randomUUID();
  const code = (
    await (await fetch(inbox + "message/" + reset.ID)).json()
  ).Text.match(/\d{6}/)[0];
  await input.fill(code);
  await p.locator("[name=password]").fill(next);
  await click("Reset password");
  await p.getByText("Password updated. Sign in again.").waitFor();
  await login(p, next);
  const replay = await p.request.post("http://127.0.0.1:5173/api/auth/reset", {
    headers: { "X-Uptime": "1" },
    data: { email, code, password },
  });
  assert.equal(replay.status(), 400);
  console.log(
    "Dashboard, analytics, profile, revocation, password change, reset and replay tests passed",
  );
} finally {
  await browser.close();
  await cleanup(email);
  await prisma.$disconnect();
}
