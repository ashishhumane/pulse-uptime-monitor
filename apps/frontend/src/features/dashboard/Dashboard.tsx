import { Card } from "../../components/ui/card";
import { Badge } from "../../components/ui/badge";
import { ArrowRight, CalendarDays } from "lucide-react";
import { date } from "../../lib/date";
import { useState } from "react";
import type { Monitor, Summary } from "../../api/types";
import { label, state } from "../monitors/model";
import {
  Globe2,
  CheckCircle2,
  Clock,
  TriangleAlert,
  ChartSpline,
} from "lucide-react";
import { lazy, Suspense } from "react";
const PerformanceChart = lazy(() => import("./PerformanceChart"));

export function Dashboard({
  monitors,
  go,
  summary,
}: {
  monitors: Monitor[];
  go: (i: number) => void;
  summary: Summary;
}) {
  const [metric, choose] = useState("Response");
  const incidents = monitors
    .flatMap((m) => m.incidents.map((i) => ({ ...i, m })))
    .sort((a, b) => b.opened - a.opened);
  const series = (summary?.trend ?? []).map((x) => ({
    time: new Date(Number(x.bucket)).toLocaleTimeString([], {
      hour: "2-digit",
      hour12: false,
      minute: "2-digit",
    }),
    Response: Number(x.good)
      ? Math.round(Number(x.latency) / Number(x.good))
      : null,
    Uptime: +((100 * Number(x.good)) / x.total).toFixed(2),
  }));
  const good = summary?.trend.reduce((v, x) => v + Number(x.good), 0) ?? 0;
  const latency =
    summary?.trend.reduce((v, x) => v + Number(x.latency), 0) ?? 0;
  const stats = [
    ["Total monitors", monitors.length, Globe2],
    [
      "Operational",
      monitors.filter((m) => state(m) === "Up").length,
      CheckCircle2,
    ],
    ["Down", monitors.filter((m) => state(m) === "Down").length, TriangleAlert],
    [
      "Avg response · 24h",
      good ? Math.round(latency / good) + " ms" : "—",
      Clock,
    ],
  ] as const;
  return (
    <>
      <section>
        {stats.map(([title, value, Icon]) => (
          <Card className="stat" key={title}>
            <div className="line">
              {title}
              <span className="tile">
                <Icon />
              </span>
            </div>
            <strong>{value}</strong>
          </Card>
        ))}
      </section>
      <div className="split overview">
        <Card className="panel">
          <div className="line">
            <h2>Performance</h2>
            <span className="period">
              <CalendarDays /> Last 24 hours
            </span>
          </div>
          <div className="segments">
            {["Response", "Uptime"].map((v) => (
              <button
                key={v}
                aria-pressed={metric === v}
                onClick={() => choose(v)}
              >
                {v === "Response" ? "Response time" : v}
              </button>
            ))}
          </div>
          {series.length ? (
            <Suspense
              fallback={
                <div role="status" className="empty">
                  Loading chart…
                </div>
              }
            >
              <PerformanceChart series={series} metric={metric} />
            </Suspense>
          ) : (
            <div className="empty">
              <ChartSpline />
              Your first check will appear here.
            </div>
          )}
        </Card>
        <Card className="panel">
          <div className="line">
            <h2>Recent incidents</h2>
            <button className="linkBtn" onClick={() => go(2)}>
              View all <ArrowRight />
            </button>
          </div>
          {!incidents.length && (
            <div className="empty">
              <CheckCircle2 />
              No incidents recorded
            </div>
          )}
          {incidents.slice(0, 3).map((i) => (
            <div className="event" key={i.m.id + "-" + i.opened}>
              <span className={i.closed ? "green" : "red"}>
                {i.closed ? <CheckCircle2 /> : <TriangleAlert />}
              </span>
              <div>
                <b title={label(i.m)}>{label(i.m)}</b>
                <small>{date(i.opened)}</small>
              </div>
              <Badge className={i.closed ? "green" : "red"}>
                {i.closed ? "Resolved" : "Ongoing"}
              </Badge>
            </div>
          ))}
        </Card>
      </div>
    </>
  );
}
