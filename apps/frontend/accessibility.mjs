import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
const require = createRequire(import.meta.url);
const dist = fileURLToPath(new URL("./dist", import.meta.url));
const preview = fileURLToPath(new URL("../../preview", import.meta.url));
const now = Date.now();
const monitors = ["Checkout", "Public API", "Marketing website"].map(
  (name, i) => ({
    id: i + 1,
    url: "https://example.org",
    settings: { name, alerts: i !== 2, channels: ["Email"] },
    status: i ? "Up" : "Down",
    period: 300,
    uptime: i ? 100 : 99.7,
    incidents: [],
    history: [],
  }),
);
const config = {
  title: "Service status",
  slug: "demo",
  published: true,
  color: "#08765d",
  announcement: "",
  components: monitors.map((m) => ({
    mid: m.id,
    label: m.settings.name,
    group: "Production",
    status: m.status,
    uptime: m.uptime,
    outages: [],
  })),
};
const fixtures = {
  "auth/me": {
    user: { email: "alex@example.org", manual: true, display_name: "Alex" },
    google: true,
  },
  "account/sessions": [true, false].map((current, i) => ({
    key: "session" + i,
    current,
    device: i ? "Firefox on Linux" : "Chrome on Windows",
    expires: now + 86400000,
  })),
  monitors,
  regions: ["local"],
  summary: {
    smtp: true,
    trend: [],
    alerts: ["Failed", "Sent", "Retry scheduled"].map((state, i) => ({
      id: i + 1,
      mid: i + 1,
      state,
      attempts: [5, 1, 2][i],
      ts: now - i * 600000,
      event_name: ["Down", "Recovered", "Test"][i],
      channel: "Email",
      next_try: now + 300000,
      sent: i === 1 ? now - 599000 : null,
      last_error: i === 1 ? null : "SMTP connection timed out",
    })),
  },
  incidents: {
    list: monitors.map((m, i) => ({
      id: i + 1,
      mid: m.id,
      manual: true,
      title: [
        "Checkout unavailable",
        "Elevated response time",
        "Scheduled maintenance",
      ][i],
      severity: i ? "Minor" : "Major",
      opened: now - 3600000 * (i + 1),
      closed: i ? now - 3600000 * i : null,
    })),
    notes: [],
    mttr: 420000,
    mtbf: 60000000,
  },
  reports: {
    prefs: { frequency: "Weekly", sla: 99.9, due: now + 86400000 },
    trend: [0, 1, 2].map((i) => ({
      bucket: Math.floor(now / 86400000) - i,
      samples: 864,
      uptime: 99.98,
      latency: 132,
    })),
    monitors: monitors.map((m) => ({
      id: m.id,
      name: m.settings.name,
      uptime: m.uptime,
      samples: 2016,
      mean: 135,
      p50: 118,
      p95: 232,
      p99: 289,
    })),
  },
  pages: [{ id: 1, config }],
  "public/demo": { ...config, updated: now },
  billing: { name: "Free", usage: 3, enabled: false },
};
fixtures["monitors/1/analytics"] = {
  monitor: monitors[0],
  stats: { total: 120, uptime: 99.7, mean: 140, fastest: 87, slowest: 231 },
  incidents: [],
  history: [],
  downtime: 20000,
  since: now - 86400000,
  now,
  step: 3600000,
  chart: Array.from({ length: 24 }, (_, bucket) => ({
    bucket,
    uptime: 100,
    latency: 140 + bucket,
  })),
};
const browser = await chromium.launch({ channel: "chrome" });
const issues = new Set();
try {
  if (process.env.PULSE_PREVIEWS) await mkdir(preview, { recursive: true });
  const page = await browser.newPage({
    colorScheme: process.env.PULSE_DARK ? "dark" : "light",
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => issues.add(error.message));
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith("/api/"))
      return route.fulfill({ json: fixtures[path.slice(5)] ?? {} });
    return route.fulfill({
      path: dist + (path.startsWith("/assets/") ? path : "/index.html"),
    });
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  async function check(name) {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(120);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      name + " overflow",
    );
    if (process.env.PULSE_PREVIEWS)
      await page.screenshot({
        path: preview + "/" + name + ".png",
        fullPage: true,
      });
    if (!(await page.evaluate(() => !!window.axe)))
      await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        })
      ).violations.map((v) => [
        v.id,
        v.nodes[0].target,
        v.nodes[0].failureSummary,
      ]),
    );
    for (const v of violations) issues.add(name + " " + v.join(" "));
  }
  for (const mobile of [false, true]) {
    const suffix = mobile ? "-mobile" : "";
    await page.setViewportSize(
      mobile ? { width: 390, height: 844 } : { width: 1380, height: 940 },
    );
    await page.goto("https://pulse.test/");
    await page.locator(".monitor").first().waitFor();
    await check("workspace" + suffix);
    await click("New monitor");
    await page.locator("dialog.editor").waitFor();
    await check("new-monitor" + suffix);
    await page.keyboard.press("Escape");
    await page.locator(".monitorTitle").first().click();
    await page.locator(".analytics").waitFor();
    await check("monitor-details" + suffix);
    await click("Back to monitors");
    for (const [name, selector] of Object.entries({
      Incidents: ".incidents",
      Notifications: ".deliveries",
      Reports: ".reports",
      Billing: "main h1:has-text('Billing')",
      Account: ".identity",
      "Status pages": ".pages",
    })) {
      if (mobile) await click("Menu");
      await click(name);
      await page.locator(selector).waitFor();
      await check(name.toLowerCase().replace(" ", "-") + suffix);
      if (name === "Account") {
        await click("Revoke");
        const dialog = page.getByRole("alertdialog");
        await dialog.waitFor();
        await check("confirmation" + suffix);
        assert(
          await dialog
            .getByText("Cancel")
            .evaluate((el) => el === document.activeElement),
        );
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
      }
    }
    await page.goto("https://pulse.test/status/demo");
    await page.locator(".healthBanner").waitFor();
    await check("public" + suffix);
    const user = fixtures["auth/me"].user;
    fixtures["auth/me"].user = null;
    for (const path of ["/", "/login", "/register"]) {
      await page.goto("https://pulse.test" + path);
      await page.locator("h1").waitFor();
      await check("guest" + (path.slice(1) || "home") + suffix);
    }
    fixtures["auth/me"].user = user;
  }
} finally {
  await browser.close();
}
if (issues.size) {
  console.error([...issues].join("\n"));
  process.exitCode = 1;
} else console.log("Desktop and mobile accessibility checks passed");
