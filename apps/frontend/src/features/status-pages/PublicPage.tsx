import { Loading, Problem, notify, failure } from "../../components/Feedback";
import { CircleCheck, TriangleAlert, Mail, Activity } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
type Public = {
  title: string;
  color: string;
  announcement: string;
  updated: number;
  components: {
    label: string;
    group: string;
    status: string;
    uptime: string | null;
    outages: { opened: number; closed: number | null }[];
  }[];
};
export function PublicPage({ slug }: { slug: string }) {
  const {
    data: p,
    isError,
    refetch,
  } = useQuery<Public>({
    queryKey: ["published", slug],
    queryFn: () => api("public/" + slug),
    refetchInterval: 30000,
    retry: false,
  });
  const [busy, lock] = useState(false);
  if (!p)
    return isError ? (
      <main className="publicStatus">
        <Problem title="Status page unavailable" retry={refetch} />
        <a href="/">Return to Pulse</a>
      </main>
    ) : (
      <Loading />
    );
  const healthy =
    p.components.length > 0 && p.components.every((c) => c.status === "Up");
  const issues = p.components.filter((c) =>
    ["Down", "Degraded"].includes(c.status),
  ).length;
  async function subscribe(enabled: boolean) {
    lock(true);
    try {
      if (!(await api("auth/me")).user) {
        failure("Sign in to Pulse in another tab first.");
        return;
      }
      await api("pages/" + slug + "/subscribe", "POST", { enabled });
      notify(
        enabled ? "Subscribed to outage and recovery emails." : "Unsubscribed.",
      );
    } catch {
      failure("Please try again.");
    } finally {
      lock(false);
    }
  }
  return (
    <main className="publicStatus">
      <a className="wordmark" href="/">
        <span>
          <Activity />
        </span>
        Pulse
      </a>
      <article style={{ borderTop: "5px solid " + p.color }}>
        <h1>{p.title}</h1>
        <div
          className={
            "healthBanner " + (healthy ? "green" : issues ? "red" : "")
          }
        >
          {healthy ? <CircleCheck /> : <TriangleAlert />}
          {healthy
            ? "All systems operational"
            : issues
              ? issues + " service" + (issues === 1 ? "" : "s") + " affected"
              : "Some services are not reporting"}
        </div>
        {isError && (
          <p role="alert">Refresh failed. Showing the last available status.</p>
        )}
        <small>
          Updated {new Date(p.updated).toLocaleString()} · Last 30 days
        </small>
        {p.announcement && (
          <p style={{ whiteSpace: "pre-wrap" }}>{p.announcement}</p>
        )}
      </article>
      {Array.from(new Set(p.components.map((c) => c.group))).map((g) => (
        <article key={g}>
          <h2>{g || "Services"}</h2>
          {p.components
            .filter((c) => c.group === g)
            .map((c, i) => (
              <div key={i} className="record">
                <div className="line">
                  <b>{c.label}</b>
                  <span className={"pill " + c.status}>{c.status}</span>
                  <span>
                    {c.uptime == null
                      ? "Awaiting checks"
                      : Number(c.uptime).toFixed(2) + "% uptime"}
                  </span>
                </div>
                {c.uptime != null && (
                  <meter
                    aria-label={c.label + " uptime over 30 days"}
                    min={0}
                    max={100}
                    value={Number(c.uptime)}
                  />
                )}
                {c.outages.map((o) => (
                  <small key={o.opened}>
                    {new Date(o.opened).toLocaleString()} —{" "}
                    {o.closed ? new Date(o.closed).toLocaleString() : "Ongoing"}
                  </small>
                ))}
              </div>
            ))}
        </article>
      ))}
      <article>
        <div className="line">
          <h2>
            <Mail />
            Email updates
          </h2>
          <a href="/login" target="_blank" rel="noreferrer">
            Pulse account
          </a>
          <button
            className="primary"
            disabled={busy}
            onClick={() => subscribe(true)}
          >
            Subscribe
          </button>
          <button disabled={busy} onClick={() => subscribe(false)}>
            Unsubscribe
          </button>
        </div>
      </article>
    </main>
  );
}
