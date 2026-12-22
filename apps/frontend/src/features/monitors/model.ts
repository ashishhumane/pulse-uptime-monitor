import type { Monitor } from "../../api/types";
import { maintenanceEnd } from "@pulse/shared/monitor";
export const label = (m: Monitor) => m.settings?.name || m.url;
export function state(m: Monitor) {
  const o = m.settings;
  return m.paused
    ? "Paused"
    : o && maintenanceEnd(o)
      ? "Maintenance"
      : m.status;
}
export function matches(m: Monitor, q: string) {
  return [m.url, m.settings?.name, m.settings?.group, m.settings?.tags]
    .join(" ")
    .toLowerCase()
    .includes(q.toLowerCase());
}
