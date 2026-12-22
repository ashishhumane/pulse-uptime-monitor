import http from "k6/http";
import { check } from "k6";
const vus = Number(__ENV.CLIENTS);
if (![10, 50, 100].includes(vus)) throw Error("Select 10, 50 or 100 clients");
export const options = {
  vus,
  duration: "30s",
  thresholds: { checks: ["rate==1"], http_req_failed: ["rate==0"] },
  summaryTrendStats: ["med", "p(95)", "p(99)"],
};
export default function () {
  const id = __VU,
    mid = id * 10;
  const index = (__ITER + id) % 3;
  const path = ["monitors", "summary", "monitors/" + mid + "/analytics?days=1"][
    index
  ];
  const r = http.get("http://api:3100/api/" + path, {
    headers: { Cookie: "pulse=" + String(id).padStart(64, "0") },
    timeout: "10s",
    redirects: 0,
  });
  check(r, {
    "valid response": (r) => {
      if (r.status !== 200) return false;
      const b = r.json();
      if (index === 0)
        return (
          b.length === 10 &&
          b.every((m) => Math.ceil(m.id / 10) === id && m.history.length === 48)
        );
      if (index === 1)
        return b.trend.reduce((n, t) => n + Number(t.total), 0) === 10000;
      return b.monitor.id === mid && Number(b.stats.total) === 1000;
    },
  });
}
export function handleSummary({ metrics: m }) {
  return {
    stdout:
      JSON.stringify({
        vus,
        requests: m.http_reqs.values.count,
        rps: m.http_reqs.values.rate,
        errors: m.http_req_failed.values.passes,
        valid: m.checks.values.rate,
        ms: m.http_req_duration.values,
      }) + "\n",
  };
}
