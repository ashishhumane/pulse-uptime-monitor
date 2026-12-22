import { Loading, Problem } from "../../components/Feedback";
import { state } from "./model";
import { Card } from "../../components/ui/card";
import {
  Activity,
  Timer,
  Clock,
  TriangleAlert,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { ArrowLeft } from "lucide-react";
import { api } from "../../api/client";
import type { Monitor } from "../../api/types";
type Analytics = {
  monitor: Monitor;
  stats: {
    total: number;
    uptime: string | null;
    fastest: number | null;
    slowest: number | null;
    mean: string | null;
  };
  chart: { bucket: number; uptime: string; latency: string | null }[];
  incidents: Monitor["incidents"];
  history: Monitor["history"];
  downtime: number;
  since: number;
  step: number;
  now: number;
};
function duration(ms: number) {
  const s = Math.floor(ms / 1000);
  return s < 60
    ? s + "s"
    : s < 3600
      ? Math.floor(s / 60) + "m " + (s % 60) + "s"
      : Math.floor(s / 3600) + "h " + Math.floor((s % 3600) / 60) + "m";
}
const date = (n: number) => new Date(n).toLocaleString();
const time = (n: number | string | null) =>
  n == null ? "—" : Math.round(+n) + " ms";
export function Details({ id, back }: { id: number; back: () => void }) {
  const [days, range] = useState(1),
    [page, turn] = useState(0),
    [metric, set] = useState("Latency");
  const { data: d, isError } = useQuery<Analytics>({
    queryKey: ["analytics", id, days, page],
    queryFn: () =>
      api("monitors/" + id + "/analytics?days=" + days + "&page=" + page),
    refetchInterval: page === 0 ? 30000 : false,
    retry: 1,
  });
  const exit = (
    <button className="back" onClick={back}>
      <ArrowLeft />
      Back to monitors
    </button>
  );
  if (!d)
    return (
      <>
        {exit}
        {isError ? <Problem title="Monitor unavailable" /> : <Loading />}
      </>
    );
  const { monitor: m, stats: s } = d;
  const points = Array.from(
    { length: Math.round((d.now - d.since) / d.step) },
    (_, i) => {
      const point = d.chart.find((x) => Number(x.bucket) === i),
        ts = d.since + i * d.step;
      return {
        ts,
        Latency: point?.latency == null ? null : Math.round(+point.latency),
        Uptime: point ? Number(Number(point.uptime).toFixed(2)) : null,
      };
    },
  );
  return (
    <div className="analytics">
      {exit}
      <div className="line">
        <h1>{m.settings?.name || new URL(m.url).hostname}</h1>
        <div className="segments">
          {[1, 7, 30].map((n) => (
            <button
              key={n}
              aria-pressed={n === days}
              onClick={() => {
                range(n);
                turn(0);
              }}
            >
              {n === 1 ? "24 hours" : n + " days"}
            </button>
          ))}
        </div>
      </div>
      <p className="monitorMeta">
        <span className={"pill " + state(m)}>{state(m)}</span> {m.url} ·{" "}
        {s.total} checks
      </p>
      <section>
        {[
          [
            "Uptime",
            s.uptime === null ? "—" : Number(s.uptime).toFixed(2) + "%",
          ],
          ["Average response", time(s.mean)],
          ["Downtime", duration(d.downtime)],
          ["Incidents", d.incidents.length],
        ].map(([k, v], index) => {
          const Icon = [Activity, Timer, Clock, TriangleAlert][index];
          return (
            <Card className="stat" key={k}>
              <div className="line">
                {k}
                <span className="tile">
                  <Icon />
                </span>
              </div>
              <strong>{v}</strong>
            </Card>
          );
        })}
      </section>
      <article>
        <div className="line">
          <h2>Performance</h2>
          <div className="segments">
            {["Latency", "Uptime"].map((v) => (
              <button
                key={v}
                aria-pressed={metric === v}
                onClick={() => set(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <p>
          Fastest {time(s.fastest)} · Slowest {time(s.slowest)} · Average{" "}
          {time(s.mean)}
        </p>
        {s.total &&
        points.some((x) => x[metric as "Latency" | "Uptime"] !== null) ? (
          <ResponsiveContainer width="100%" height={230}>
            <AreaChart data={points} margin={{ top: 15, right: 25, bottom: 8 }}>
              <CartesianGrid
                vertical={false}
                stroke="var(--edge)"
                strokeDasharray="4 4"
              />
              <XAxis
                stroke="var(--sub)"
                axisLine={false}
                tickLine={false}
                dataKey="ts"
                tickFormatter={(n) =>
                  days === 1
                    ? new Date(n).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : new Date(n).toLocaleDateString([], {
                        month: "short",
                        day: "numeric",
                      })
                }
                minTickGap={40}
              />
              <YAxis
                stroke="var(--sub)"
                axisLine={false}
                tickLine={false}
                domain={metric === "Uptime" ? [0, 100] : [0, "auto"]}
                width={62}
                unit={metric === "Latency" ? "ms" : "%"}
              />
              <Tooltip
                contentStyle={{
                  background: "var(--surface)",
                  borderRadius: 10,
                  border: "1px solid var(--edge)",
                }}
                labelFormatter={(n) => date(Number(n))}
              />
              <Area
                dataKey={metric}
                unit={metric === "Latency" ? " ms" : "%"}
                stroke="var(--plot)"
                strokeWidth={2}
                type="monotone"
                fill="var(--plot)"
                fillOpacity={0.12}
                dot={{ r: 2 }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <p>No matching checks in this period.</p>
        )}
        <small>
          Uptime uses all checks. Latency uses successful checks. Downtime
          counts confirmed incident time within the selected period.
        </small>
      </article>
      <div className="pair">
        <article>
          <h2>Incident timeline</h2>
          {!d.incidents.length && <p>No incidents during this period.</p>}
          {d.incidents.map((i) => (
            <div className="record outage" key={i.opened}>
              <b>
                {i.closed ? "Resolved" : "Ongoing"} ·{" "}
                {duration((i.closed ?? d.now) - i.opened)}
              </b>
              <small>
                {date(i.opened)} — {i.closed ? date(i.closed) : "Now"}
              </small>
            </div>
          ))}
        </article>
        <article>
          <h2>
            <ShieldCheck /> TLS certificate
          </h2>
          {m.cert_expiry ? (
            <>
              <p>Expires {date(m.cert_expiry)}</p>
              <b>
                {m.cert_expiry <= Date.now()
                  ? "Expired"
                  : Math.ceil((m.cert_expiry - Date.now()) / 86400000) +
                    " days remaining"}
              </b>
            </>
          ) : (
            <p>
              {m.url.startsWith("https:")
                ? "No certificate recorded yet."
                : "HTTP monitor without TLS."}
            </p>
          )}
        </article>
      </div>
      <article>
        <div className="line">
          <h2>Check history</h2>
          <div className="tools">
            <button disabled={!page} onClick={() => turn(page - 1)}>
              Previous
            </button>
            {page + 1}
            <button
              disabled={(page + 1) * 20 >= s.total}
              onClick={() => turn(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
        {!d.history.length && <p>No checks recorded.</p>}
        {d.history.map((h) => (
          <div className="line record" key={h.ts}>
            <span>{date(h.ts)}</span>
            <b className={h.ok ? "pill Up" : "pill Down"}>
              {h.ok ? "Passed" : "Failed"} · {h.detail} · {h.region}
            </b>
            <span>{time(h.ms)}</span>
          </div>
        ))}
      </article>
    </div>
  );
}
