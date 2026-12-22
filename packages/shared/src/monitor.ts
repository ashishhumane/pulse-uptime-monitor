import { z } from "zod";
export const schema = z
  .object({
    name: z.string().trim().max(60).default(""),
    group: z.string().trim().max(40).default(""),
    tags: z.string().max(120).default(""),
    kind: z.enum(["HTTP", "TCP", "DNS", "Ping", "Heartbeat"]).default("HTTP"),
    port: z.number().int().min(1).max(65535).default(443),
    record: z.enum(["A", "AAAA", "CNAME", "TXT", "MX", "NS"]).default("A"),
    answer: z.string().trim().max(250).default(""),
    payload: z.string().max(8192).default(""),
    path: z
      .string()
      .regex(/^[a-zA-Z0-9_.-]{0,128}$/)
      .default(""),
    value: z.string().max(250).default(""),
    threshold: z.number().int().min(0).max(120000).default(0),
    repeat: z.enum(["Once", "Daily", "Weekly"]).default("Once"),
    regions: z
      .array(z.string().regex(/^[a-z0-9-]{1,30}$/))
      .min(1)
      .max(12)
      .default(["local"]),
    method: z.enum(["GET", "HEAD", "POST"]).default("GET"),
    expected: z.number().int().min(100).max(599).nullable().default(null),
    timeout: z.number().int().min(1).max(30).default(10),
    retries: z.number().int().min(0).max(3).default(0),
    keyword: z.string().max(150).default(""),
    headers: z
      .record(
        z.string().regex(/^(accept|accept-language|x-[a-z0-9-]+)$/i),
        z.string().regex(/^[ -~]{1,256}$/),
      )
      .default({}),
    start: z.number().int().nonnegative().default(0),
    end: z.number().int().nonnegative().default(0),
    sslDays: z.number().int().min(0).max(90).default(0),
    channels: z
      .array(
        z.enum([
          "Email",
          "Copies",
          "Discord",
          "Slack",
          "Teams",
          "Telegram",
          "SMS",
          "Webhook",
        ]),
      )
      .min(1)
      .max(8)
      .default(["Email"])
      .transform((values) => [...new Set(values)]),
    cooldown: z.number().int().min(0).max(1440).default(0),
    escalate: z.number().int().min(0).max(1440).default(0),
    alerts: z.boolean().default(false),
  })
  .refine(
    (o) => (o.end === 0 && o.start === 0) || (o.start > 0 && o.end > o.start),
    "Choose both maintenance dates, with end after start.",
  )
  .refine(
    (o) => (!o.keyword && !o.path) || o.method !== "HEAD",
    "Body checks require GET or POST.",
  )
  .refine(
    (o) => o.method !== "POST" || validJSON(o.payload),
    "POST requires a valid JSON body.",
  )
  .refine(
    (o) => !o.path || validJSON(o.value),
    "Use JSON for the expected value, including quotes for strings.",
  )
  .refine(
    (o) =>
      o.repeat === "Once" ||
      (o.start > 0 &&
        o.end - o.start < (o.repeat === "Daily" ? 1 : 7) * 86400000),
    "Choose a maintenance window shorter than its repeat interval.",
  );
function validJSON(text: string) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}
export type Options = z.infer<typeof schema>;
export const defaults = schema.parse({});
export function maintenanceEnd(
  o: Pick<Options, "start" | "end" | "repeat">,
  now = Date.now(),
) {
  if (!o.start || now < o.start) return 0;
  const interval =
    o.repeat === "Weekly" ? 604800000 : o.repeat === "Daily" ? 86400000 : 0;
  const end =
    o.end + (interval ? Math.floor((now - o.start) / interval) * interval : 0);
  return end > now ? end : 0;
}
export function transition(
  status: string,
  failures: number,
  ok: boolean,
  ms: number,
  limit: number,
) {
  const count = ok ? 0 : failures + 1;
  return {
    failures: count,
    status: ok
      ? limit > 0 && ms > limit
        ? "Degraded"
        : "Up"
      : count >= 2
        ? "Down"
        : status,
  };
}
