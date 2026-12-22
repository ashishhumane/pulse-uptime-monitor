import {
  Loading,
  Problem,
  Empty,
  notify,
  failure,
} from "../../components/Feedback";
import {
  ChartNoAxesColumn,
  CalendarClock,
  Download,
  Printer,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../../api/client";
type Stats = {
  prefs: { sla: number; frequency: string; due: number | null };
  monitors: {
    id: number;
    name: string;
    samples: number;
    uptime: number | null;
    mean: number | null;
    p50: number | null;
    p95: number | null;
    p99: number | null;
  }[];
  trend: {
    bucket: number;
    samples: number;
    uptime: string;
    latency: string | null;
  }[];
};
const cell = (v: unknown) =>
  '"' +
  String(v ?? "")
    .replace(/^[\s]*[=+@-]/, "'$&")
    .replaceAll('"', '""') +
  '"';
export function Reports() {
  const [days, range] = useState(7);
  const { data, refetch, isError } = useQuery<Stats>({
    queryKey: ["report", days],
    queryFn: () => api("reports?days=" + days),
  });
  if (!data)
    return isError ? (
      <Problem title="Report unavailable" retry={refetch} />
    ) : (
      <Loading />
    );
  const { monitors, prefs, trend } = data;
  const list = [
    [
      "Monitor",
      "Checks",
      "Uptime %",
      "Average ms",
      "P50 ms",
      "P95 ms",
      "P99 ms",
      "SLA " + prefs.sla + "%",
    ],
    ...monitors.map((m) => [
      m.name,
      m.samples,
      m.uptime?.toFixed(3),
      m.mean,
      m.p50,
      m.p95,
      m.p99,
      m.uptime === null ? "—" : m.uptime >= prefs.sla ? "Met" : "Missed",
    ]),
  ];
  const csv = list.map((row) => row.map(cell).join(",")).join("\r\n");
  return (
    <div className="reports workspace">
      <div className="line">
        <h1>Reports · {days === 1 ? "24 hours" : days + " days"}</h1>
        <div className="line reportActions">
          <select
            aria-label="Report period"
            value={days}
            onChange={(e) => range(+e.target.value)}
          >
            <option value="1">24 hours</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
          </select>
          <a
            href={"data:text/csv;charset=utf-8," + encodeURIComponent(csv)}
            download="uptime.csv"
          >
            <Download />
            Export CSV
          </a>
          <button onClick={() => window.print()}>
            <Printer />
            Print / Save PDF
          </button>
        </div>
      </div>
      <article>
        <h2>
          <ChartNoAxesColumn />
          Monitor comparison
        </h2>
        <div className="snapshot">
          <div>
            Checks
            <strong>
              {monitors
                .reduce((n, m) => n + Number(m.samples), 0)
                .toLocaleString()}
            </strong>
          </div>
          <div>
            Met SLA
            <strong>
              {
                monitors.filter(
                  (m) => m.uptime !== null && m.uptime >= prefs.sla,
                ).length
              }
            </strong>
          </div>
          <div>
            Missed SLA
            <strong>
              {
                monitors.filter(
                  (m) => m.uptime !== null && m.uptime < prefs.sla,
                ).length
              }
            </strong>
          </div>
        </div>
        {!monitors.length ? (
          <Empty title="Add a monitor to compare uptime" />
        ) : (
          <>
            <div
              className="scroll"
              tabIndex={0}
              role="region"
              aria-label="Monitor comparison table"
            >
              <table aria-label="Monitor performance">
                <tbody>
                  {list.map((row, i) => (
                    <tr key={i}>
                      {row.map((v, n) =>
                        i ? (
                          <td key={n}>
                            {n === 7 ? (
                              <span
                                className={
                                  "pill " +
                                  (v === "Met"
                                    ? "green"
                                    : v === "Missed"
                                      ? "red"
                                      : "")
                                }
                              >
                                {v}
                              </span>
                            ) : (
                              (v ?? "—")
                            )}
                          </td>
                        ) : (
                          <th key={n}>{v}</th>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <small>Latency percentiles include successful checks only.</small>
          </>
        )}
      </article>
      <article>
        <h2>
          <CalendarClock />
          Report settings
        </h2>
        <form
          className="line"
          onSubmit={async (e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            try {
              await api("reports", "POST", {
                sla: Number(d.get("sla")),
                frequency: d.get("frequency"),
              });
              await refetch();
              notify("Preferences saved.");
            } catch {
              failure("Could not save preferences.");
            }
          }}
        >
          <label>
            SLA target (%)
            <input
              type="number"
              min="0"
              max="100"
              step=".001"
              name="sla"
              required
              defaultValue={prefs.sla}
            />
          </label>
          <label>
            Email schedule
            <select name="frequency" defaultValue={prefs.frequency}>
              <option>Off</option>
              <option>Weekly</option>
              <option>Monthly</option>
            </select>
          </label>
          <button className="primary">Save preferences</button>
        </form>

        {prefs.due && (
          <p>Next delivery {new Date(prefs.due).toLocaleString()}</p>
        )}
      </article>
      <article>
        <h2>{days === 1 ? "Hourly" : "Daily"} performance · UTC</h2>
        {!trend.length && <Empty title="No checks in this period" />}
        {trend.map((t) => (
          <div className="line record" key={t.bucket}>
            <b>
              {new Date(t.bucket * (days === 1 ? 3600000 : 86400000))
                .toISOString()
                .slice(0, days === 1 ? 13 : 10)
                .replace("T", " ")}
            </b>
            <meter
              min="0"
              max="100"
              value={Number(t.uptime)}
              aria-label="Uptime percentage"
            />
            {t.samples} checks · {Number(t.uptime).toFixed(2)}% uptime ·{" "}
            {t.latency === null ? "—" : Math.round(+t.latency) + " ms"}
          </div>
        ))}
      </article>
    </div>
  );
}
