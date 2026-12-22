import type { Options } from "@pulse/shared/monitor";
export type Monitor = {
  id: number;
  url: string;
  settings: Options | null;
  status: string;
  paused: number;
  period: number;
  uptime: number | null;
  cert_expiry: number | null;
  history: {
    ts: number;
    ok: boolean;
    ms: number;
    detail: string;
    region: string;
  }[];
  incidents: { opened: number; closed: number | null }[];
};
export type Summary = {
  smtp: boolean;
  trend: { bucket: number; total: number; good: string; latency: string }[];
  alerts: {
    id: number;
    mid: number;
    ts: number;
    sent: number | null;
    attempts: number;
    next_try: number;
    last_error: string | null;
    state: string;
    event_name: string;
    channel: string;
  }[];
};
