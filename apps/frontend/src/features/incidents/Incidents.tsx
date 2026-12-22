import { Loading, Problem, Empty, notify } from "../../components/Feedback";
import { TriangleAlert, Timer, Activity } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api } from "../../api/client";
import type { Monitor } from "../../api/types";
type Incident = {
  id: number;
  mid: number;
  url: string;
  manual: boolean;
  title: string;
  opened: number;
  closed: number | null;
  severity: string;
  assignee: string;
  cause: string;
  acknowledged: number | null;
};
type Data = {
  list: Incident[];
  notes: { id: number; incident: number; message: string; ts: number }[];
  mttr: number | null;
  mtbf: number | null;
};
const date = (t: number) => new Date(t).toLocaleString();
const minutes = (n: number | null) =>
  n == null ? "—" : (n / 60000).toFixed(1) + " min";
function Level({ value = "Major" }) {
  return (
    <label>
      Severity
      <select name="severity" defaultValue={value}>
        <option>Minor</option>
        <option>Major</option>
        <option>Critical</option>
      </select>
    </label>
  );
}
export function Incidents({ monitors }: { monitors: Monitor[] }) {
  const { data, refetch, isError } = useQuery<Data>({
    queryKey: ["incidents"],
    queryFn: () => api("incidents"),
    refetchInterval: 15000,
  });
  const [filter, choose] = useState("All");
  const [error, warn] = useState(""),
    [busy, lock] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>, id?: number) {
    e.preventDefault();
    const form = e.currentTarget;
    const action =
      (e.nativeEvent as SubmitEvent).submitter?.textContent || "Save";
    warn("");
    lock(true);
    try {
      await api(id ? "incidents/" + id : "incidents", id ? "PATCH" : "POST", {
        ...Object.fromEntries(new FormData(form)),
        action,
      });
      await refetch();
      notify(id ? "Incident updated" : "Incident reported");
      if (!id) {
        form.reset();
        form.closest("details")?.removeAttribute("open");
        choose("All");
      } else (form.elements.namedItem("note") as HTMLInputElement).value = "";
    } catch (e: any) {
      warn(e.message);
    } finally {
      lock(false);
    }
  }
  if (!data)
    return isError ? (
      <Problem title="Unable to load incidents" retry={refetch} />
    ) : (
      <Loading />
    );
  const visible = data.list.filter(
    (i) => filter === "All" || (filter === "Resolved" ? !!i.closed : !i.closed),
  );
  return (
    <div className="account workspace incidents">
      <article>
        <div className="line">
          <h2>
            <TriangleAlert />
            Incident log
          </h2>
          <a
            download="incidents.json"
            href={
              "data:application/json;charset=utf-8," +
              encodeURIComponent(JSON.stringify(data, null, 2))
            }
          >
            Export JSON
          </a>
        </div>
        <div className="snapshot">
          <div>
            Unresolved
            <strong>{data.list.filter((i) => !i.closed).length}</strong>
          </div>
          <div>
            <Timer />
            Mean recovery<strong>{minutes(data.mttr)}</strong>
          </div>
          <div>
            <Activity />
            Mean time between failures<strong>{minutes(data.mtbf)}</strong>
          </div>
        </div>
        <small>
          Based on automatic incidents. Manual reports do not affect measured
          downtime.
        </small>
        {monitors.length > 0 && (
          <details>
            <summary>Report incident</summary>
            <form onSubmit={(e) => save(e)}>
              <label>
                Monitor
                <select name="mid">
                  {monitors.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.settings?.name || m.url}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Title
                <input name="title" maxLength={120} required />
              </label>
              <Level />
              <button disabled={busy} className="primary">
                Create incident
              </button>
            </form>
          </details>
        )}
        {error && <p role="alert">{error}</p>}
      </article>
      <div className="segments">
        {["All", "Unresolved", "Resolved"].map((v) => (
          <button key={v} aria-pressed={filter === v} onClick={() => choose(v)}>
            {v}
          </button>
        ))}
      </div>
      {!visible.length && (
        <article>
          <Empty
            title={
              filter === "All"
                ? "No incidents recorded"
                : "No " + filter.toLowerCase() + " incidents"
            }
          />
        </article>
      )}
      {visible.map((i) => (
        <article key={i.id}>
          <div className="line">
            <b>
              {i.title || "Automatic outage"} ·{" "}
              {monitors.find((m) => m.id === i.mid)?.settings?.name || i.url}
            </b>
            <span className={"pill " + (i.closed ? "green" : "red")}>
              {i.severity} ·{" "}
              {i.closed ? "Resolved" : i.acknowledged ? "Acknowledged" : "Open"}
            </span>
          </div>
          <p>
            {date(i.opened)} — {i.closed ? date(i.closed) : "Ongoing"}
          </p>
          <details>
            <summary>Timeline and updates</summary>
            <div className="notes">
              <p>{date(i.opened)} · Incident opened</p>
              {data.notes
                .filter((n) => n.incident === i.id)
                .sort((a, b) => a.ts - b.ts)
                .map((n) => (
                  <p key={n.id}>
                    {date(n.ts)} · {n.message}
                  </p>
                ))}
              {i.closed && <p>{date(i.closed)} · Incident resolved</p>}
            </div>
            <form onSubmit={(e) => save(e, i.id)}>
              <div className="pair">
                <Level value={i.severity} />
                <label>
                  Assigned to
                  <input
                    name="assignee"
                    maxLength={100}
                    defaultValue={i.assignee}
                  />
                </label>
              </div>
              <label>
                Root cause
                <textarea
                  maxLength={1000}
                  name="cause"
                  defaultValue={i.cause}
                />
              </label>
              <label>
                Timeline note
                <input name="note" maxLength={1000} />
              </label>
              <div className="line">
                <button className="primary" disabled={busy}>
                  Save
                </button>
                {!i.acknowledged && !i.closed && (
                  <button disabled={busy}>Acknowledge</button>
                )}
                {!!i.manual && !i.closed && (
                  <button disabled={busy}>Resolve</button>
                )}
              </div>
            </form>
          </details>
        </article>
      ))}
    </div>
  );
}
