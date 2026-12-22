import { Empty } from "../../components/Feedback";
import { Mail, SlidersHorizontal, History } from "lucide-react";
import { useState } from "react";
import { date } from "../../lib/date";
import type { Monitor, Summary } from "../../api/types";

import { api } from "../../api/client";
import { label } from "../monitors/model";
type Props = {
  edit: (m: Monitor) => void;
  monitors: Monitor[];
  summary: Summary;
  email: string;
  refetch: () => Promise<unknown>;
  notify: (value: string) => void;
  warn: (value: string) => void;
};
export function Notifications({
  edit,
  monitors,
  summary,
  email,
  refetch,
  notify,
  warn,
}: Props) {
  const [retrying, setRetrying] = useState<number | null>(null);
  const [filter, setFilter] = useState("All");
  const rows = summary.alerts.filter(
    (a) => filter === "All" || a.state === filter,
  );
  return (
    <div className="workspace deliveries">
      <div className="pair">
        <article>
          <h2>
            <Mail />
            Email notifications
          </h2>
          {monitors.length > 0 && (
            <form
              className="line"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api(
                    "alerts/test",
                    "POST",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                  notify("Test email queued");
                  await refetch();
                } catch (e: any) {
                  warn(e.message);
                }
              }}
            >
              <select name="mid" aria-label="Test monitor">
                {monitors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {label(m)}
                  </option>
                ))}
              </select>
              <input type="hidden" name="channel" value="Email" />
              <button className="primary" disabled={!summary.smtp}>
                Send test email
              </button>
            </form>
          )}
          <p>
            {summary.smtp
              ? "Delivery to " + email
              : "SMTP is not configured. Add your sender settings in .env and restart."}
          </p>
        </article>
        <article>
          <h2>
            <SlidersHorizontal />
            Monitor preferences
          </h2>
          <p>
            {monitors.filter((m) => m.settings?.alerts).length} of{" "}
            {monitors.length} monitors have email alerts enabled.
          </p>
          {monitors.length > 0 ? (
            <form
              className="line"
              onSubmit={(e) => {
                e.preventDefault();
                const m = monitors.find(
                  (m) =>
                    m.id === Number(new FormData(e.currentTarget).get("mid")),
                );
                if (m) edit(m);
              }}
            >
              <select name="mid" aria-label="Monitor preferences">
                {monitors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {label(m)} · {m.settings?.alerts ? "On" : "Off"}
                  </option>
                ))}
              </select>
              <button>Edit preferences</button>
            </form>
          ) : (
            <small>Add a monitor to configure alerts.</small>
          )}
        </article>
      </div>
      <article>
        <div className="line">
          <h2>
            <History />
            Recent deliveries
          </h2>
          <label>
            Delivery status{" "}
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              {[
                "All",
                "Sent",
                "Failed",
                "Queued",
                "Sending",
                "Retry scheduled",
                "Scheduled",
                "Disabled",
              ].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        </div>
        {!rows.length && (
          <Empty
            title={
              summary.alerts.length
                ? "No deliveries match this status"
                : "No alerts yet"
            }
          >
            {summary.alerts.length ? (
              <button onClick={() => setFilter("All")}>Clear filter</button>
            ) : (
              <span>Test emails and monitor alerts will appear here.</span>
            )}
          </Empty>
        )}
        {rows.map((a) => {
          const monitor = monitors.find((m) => m.id === a.mid);
          return (
            <section
              key={a.id}
              style={{ padding: "16px 0", borderBottom: "1px solid #94a3b844" }}
            >
              <div className="line">
                <strong>
                  {monitor ? label(monitor) : "Monitor " + a.mid} ·{" "}
                  {a.event_name}
                </strong>
                <span
                  className={
                    "pill " +
                    (a.state === "Failed"
                      ? "red"
                      : a.state === "Sent"
                        ? "green"
                        : "")
                  }
                >
                  {a.state}
                </span>
                {a.state === "Failed" && (
                  <button
                    disabled={!summary.smtp || retrying !== null}
                    onClick={async () => {
                      setRetrying(a.id);
                      try {
                        await api("alerts/" + a.id + "/retry", "POST");
                        notify("Email queued for retry");
                        await refetch();
                      } catch (e) {
                        warn(
                          e instanceof Error
                            ? e.message
                            : "Could not retry email",
                        );
                      } finally {
                        setRetrying(null);
                      }
                    }}
                  >
                    {retrying === a.id ? "Queuing…" : "Retry email"}
                  </button>
                )}
              </div>
              <small>
                {date(a.ts)} · {a.attempts}/5 attempts
                {a.sent
                  ? " · Sent " + date(a.sent)
                  : a.state === "Retry scheduled"
                    ? " · Next retry " + date(a.next_try)
                    : a.state === "Scheduled"
                      ? " · Scheduled for " + date(a.next_try)
                      : ""}
              </small>
              {a.last_error && !a.sent && <div>{a.last_error}</div>}
            </section>
          );
        })}
      </article>
    </div>
  );
}
