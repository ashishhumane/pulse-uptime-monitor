import { useState, useRef, useEffect } from "react";
import { Globe2, Network, Server, Radio, HeartPulse, X } from "lucide-react";
import { defaults, schema } from "@pulse/shared/monitor";
import type { Monitor } from "../../api/types";
function local(ms: number) {
  const d = new Date(ms);
  return ms
    ? new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    : "";
}
export function Editor({
  monitor: m,
  close,
  save,
}: {
  monitor?: Monitor;
  close: () => void;
  save: (data: object) => Promise<void>;
}) {
  const o = { ...defaults, ...m?.settings };
  const [kind, type] = useState(o.kind),
    [method, verb] = useState(o.method),
    [regions, configure] = useState(o.regions);
  useEffect(() => {
    fetch("/api/regions")
      .then((r) => r.json())
      .then(configure)
      .catch(() => {});
  }, []);

  const ref = useRef<HTMLDialogElement>(null);
  const [error, warn] = useState(""),
    [busy, set] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className="editor"
      aria-labelledby="editor-title"
      ref={ref}
      onCancel={close}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          set(true);
          warn("");
          try {
            const form = new FormData(e.currentTarget);
            const d = Object.fromEntries(
              new FormData(e.currentTarget),
            ) as Record<string, string>;
            const settings = schema.safeParse({
              ...d,
              kind,
              method: kind === "HTTP" ? method : "GET",
              regions: form.getAll("regions"),
              port: Number(d.port || 443),
              threshold: Number(d.threshold || 0),
              alerts: !!d.alerts,
              channels: ["Email"],
              escalate: Number(d.escalate),
              cooldown: Number(d.cooldown),
              expected: Number(d.expected) || null,
              timeout: Number(d.timeout),
              retries: Number(d.retries),
              headers: JSON.parse(d.headers || "{}"),
              start: Date.parse(d.start) || 0,
              end: Date.parse(d.end) || 0,
              sslDays: Number(d.sslDays || 0),
            });
            if (!settings.success)
              throw Error(settings.error.issues[0].message);
            await save({
              url:
                kind === "HTTP" || m
                  ? d.url
                  : kind === "Heartbeat"
                    ? "https://heartbeat.invalid/" + crypto.randomUUID()
                    : "https://" + d.url + "/",
              period: Number(d.period),
              settings: settings.data,
            });
            close();
          } catch (e: any) {
            warn(e.message);
          } finally {
            set(false);
          }
        }}
      >
        <div className="line">
          <h2 id="editor-title">{m ? "Edit monitor" : "New monitor"}</h2>
          <button aria-label="Close" type="button" onClick={close}>
            <X />
          </button>
        </div>
        <fieldset className="types">
          <legend>Monitor type</legend>
          <div>
            {(["HTTP", "TCP", "DNS", "Ping", "Heartbeat"] as const).map(
              (k, i) => {
                const Icon = [Globe2, Server, Network, Radio, HeartPulse][i];
                return (
                  <button
                    key={k}
                    type="button"
                    disabled={!!m && k !== kind}
                    aria-pressed={kind === k}
                    onClick={() => type(k)}
                  >
                    <Icon />
                    {k}
                  </button>
                );
              },
            )}
          </div>
        </fieldset>
        {kind === "Heartbeat" ? (
          <p>
            Send a POST at least once per interval. Generate your token from the
            monitor list after saving.
          </p>
        ) : (
          <label>
            {kind === "HTTP" ? "Website or API URL" : "Host name"}
            <input
              name="url"
              required
              type={kind === "HTTP" ? "url" : "text"}
              placeholder={
                kind === "HTTP" ? "https://example.com" : "example.com"
              }
              readOnly={!!m}
              defaultValue={m?.url}
            />
          </label>
        )}
        {kind === "TCP" && (
          <label>
            TCP port
            <input
              name="port"
              type="number"
              required
              min="1"
              max="65535"
              defaultValue={o.port}
            />
          </label>
        )}
        {kind === "DNS" && (
          <div className="pair">
            <label>
              Record
              <select name="record" defaultValue={o.record}>
                {["A", "AAAA", "CNAME", "TXT", "MX", "NS"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Required answer (optional)
              <input name="answer" defaultValue={o.answer} />
            </label>
          </div>
        )}
        <div className="pair">
          <label>
            Display name
            <input
              name="name"
              placeholder="Public API"
              required={kind === "Heartbeat"}
              maxLength={60}
              defaultValue={o.name}
            />
          </label>
          <label>
            Interval
            <select name="period" defaultValue={m?.period ?? 60}>
              {[1, 5, 10].map((n) => (
                <option value={n * 60} key={n}>
                  Every {n} min
                </option>
              ))}
            </select>
          </label>
          <label>
            Group
            <input
              placeholder="Production"
              name="group"
              defaultValue={o.group}
            />
          </label>
          <label>
            Tags
            <input
              name="tags"
              placeholder="api, production"
              defaultValue={o.tags}
            />
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            name="alerts"
            defaultChecked={o.alerts && o.channels.includes("Email")}
          />
          <span>
            Email alerts
            <small>
              Outages, recoveries, slow responses and certificate expiry
            </small>
          </span>
        </label>
        <details>
          <summary>Notification settings</summary>

          <label>
            Repeat if still down after (minutes, 0 disables)
            <input
              type="number"
              min="0"
              max="1440"
              name="escalate"
              defaultValue={o.escalate}
            />
          </label>
          <label>
            Slow response alert cooldown (minutes)
            <input
              type="number"
              min="0"
              max="1440"
              name="cooldown"
              defaultValue={o.cooldown}
            />
          </label>
        </details>
        <details>
          <summary>Check settings</summary>
          <label>
            Degraded above (ms, 0 disables)
            <input
              type="number"
              min="0"
              max="120000"
              name="threshold"
              defaultValue={o.threshold}
            />
          </label>
          <p>Rotate checks across these regions</p>
          {regions.map((r) => (
            <label className="check" key={r}>
              <input
                type="checkbox"
                name="regions"
                value={r}
                defaultChecked={o.regions.includes(r)}
              />
              {r}
            </label>
          ))}
          <div className="pair">
            <label>
              Method
              <select
                name="method"
                disabled={kind !== "HTTP"}
                value={method}
                onChange={(e) => verb(e.target.value as typeof method)}
              >
                <option>GET</option>
                <option>HEAD</option>
                <option>POST</option>
              </select>
            </label>
            <label>
              Expected status
              <input
                type="number"
                name="expected"
                placeholder="200–399"
                min="100"
                max="599"
                defaultValue={o.expected ?? ""}
              />
            </label>
            <label>
              Timeout (seconds)
              <input
                type="number"
                name="timeout"
                min="1"
                max="30"
                defaultValue={o.timeout}
              />
            </label>
            <label>
              Retries
              <input
                type="number"
                name="retries"
                min="0"
                max="3"
                defaultValue={o.retries}
              />
            </label>
          </div>
          <label>
            Required text (GET or POST)
            <input name="keyword" defaultValue={o.keyword} />
          </label>
          <label>
            Headers as JSON · Accept, Accept-Language or X-*
            <input name="headers" defaultValue={JSON.stringify(o.headers)} />
          </label>
          {kind === "HTTP" && method === "POST" && (
            <label>
              POST body (JSON)
              <textarea
                name="payload"
                required
                defaultValue={o.payload || "{}"}
              />
              Use only endpoints safe to call repeatedly.
            </label>
          )}
          {kind === "HTTP" && method !== "HEAD" && (
            <div className="pair">
              <label>
                JSON field
                <input
                  name="path"
                  placeholder="data.status"
                  defaultValue={o.path}
                />
              </label>
              <label>
                Expected JSON value
                <input
                  name="value"
                  placeholder={'"ok"'}
                  defaultValue={o.value}
                />
              </label>
            </div>
          )}
          Stored in plain text. Leave out secrets.
        </details>
        <details>
          <summary>TLS certificate and maintenance</summary>
          <label>
            Certificate warning in days (0 disables)
            <input
              name="sslDays"
              type="number"
              min="0"
              max="90"
              defaultValue={o.sslDays}
            />
          </label>
          <div className="pair">
            <label>
              Pause from
              <input
                type="datetime-local"
                name="start"
                defaultValue={local(o.start)}
              />
            </label>
            <label>
              Resume at
              <input
                type="datetime-local"
                name="end"
                defaultValue={local(o.end)}
              />
            </label>
          </div>
          <label>
            Repeat
            <select name="repeat" defaultValue={o.repeat}>
              <option>Once</option>
              <option>Daily</option>
              <option>Weekly</option>
            </select>
          </label>
          Times start in your local zone. Recurrences use fixed 24-hour or 7-day
          intervals.
        </details>
        {error && <span role="alert">{error}</span>}
        <div className="editorFoot">
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : m ? "Save changes" : "Create monitor"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
