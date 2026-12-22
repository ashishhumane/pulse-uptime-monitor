import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "../../components/ui/dropdown-menu";
import { Ellipsis, Search } from "lucide-react";
import { date } from "../../lib/date";
import type { Monitor } from "../../api/types";
import {
  Globe2,
  Play,
  Pause,
  Pencil,
  Trash2,
  RefreshCw,
  KeyRound,
} from "lucide-react";
import { matches, state, label } from "./model";
type Props = {
  monitors: Monitor[];
  search: string;
  find: (value: string) => void;
  select: (id: number) => void;
  edit: (m: Monitor) => void;
  trigger: (m: Monitor, token?: boolean) => void;
  act: (m: Monitor, method: string) => void;
};
export function MonitorList({
  monitors,
  search,
  find,
  select,
  edit,
  trigger,
  act,
}: Props) {
  return (
    <article className="monitorPanel">
      <div className="line">
        <h2>
          Monitors <span className="count">{monitors.length}</span>
        </h2>
        <div className="searchBox">
          <Search />
          <input
            type="search"
            aria-label="Search monitors"
            placeholder="Search monitors…"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
        </div>
      </div>
      {!monitors.length && (
        <div className="empty">
          <Globe2 />
          Add your first website or API to start monitoring.
        </div>
      )}
      {monitors.length > 0 && !monitors.some((m) => matches(m, search)) && (
        <div className="empty compact">
          <p>No matching monitors</p>
          <button onClick={() => find("")}>Clear search</button>
        </div>
      )}
      {monitors
        .filter((m) => matches(m, search))
        .map((m) => {
          const h = m.history[0];
          return (
            <div key={m.id} className="monitor">
              <div>
                <span className={"pill " + state(m)}>{state(m)}</span>{" "}
                <button
                  className="monitorTitle"
                  title={m.url}
                  onClick={() => select(m.id)}
                >
                  {label(m)}
                </button>
                <small>
                  {[
                    m.settings?.group,
                    m.settings?.tags,
                    m.settings?.kind && m.settings.kind !== "HTTP"
                      ? m.settings.kind
                      : m.settings?.method || "GET",
                    m.period / 60 + " min",
                    m.settings?.alerts ? "Email on" : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                {m.cert_expiry && (
                  <small>
                    TLS expires {new Date(m.cert_expiry).toLocaleDateString()}
                  </small>
                )}
              </div>
              <div>
                <div className="bars">
                  {Array.from({ length: 48 }, (_, i) => {
                    const p = m.history[47 - i];
                    return (
                      <i
                        key={i}
                        title={
                          p &&
                          date(p.ts) + " · " + p.detail + " · " + p.ms + " ms"
                        }
                        className={p ? (p.ok ? "Up" : "Down") : ""}
                      />
                    );
                  })}
                </div>
                <small>
                  {m.uptime === null
                    ? "Awaiting checks"
                    : m.uptime.toFixed(2) + "% uptime · 24h"}{" "}
                  {h && " · " + h.detail + " · " + h.ms + " ms"}
                </small>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={"Actions for " + label(m)}
                  className="actions"
                >
                  <Ellipsis />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    title="Check now"
                    disabled={!!m.paused || state(m) === "Maintenance"}
                    onClick={() => trigger(m)}
                  >
                    <RefreshCw />
                    Check now
                  </DropdownMenuItem>
                  {m.settings?.kind === "Heartbeat" && (
                    <DropdownMenuItem
                      title="Generate heartbeat token"
                      onClick={() => trigger(m, true)}
                    >
                      <KeyRound />
                      Generate heartbeat token
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem title="Edit" onClick={() => edit(m)}>
                    <Pencil />
                    Edit
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    title={m.paused ? "Resume" : "Pause"}
                    onClick={() => act(m, "PATCH")}
                  >
                    {m.paused ? <Play /> : <Pause />}
                    {m.paused ? "Resume" : "Pause"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    title="Delete"
                    onClick={() => act(m, "DELETE")}
                  >
                    <Trash2 />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        })}
    </article>
  );
}
