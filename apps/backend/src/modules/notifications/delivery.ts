export function failureReason(error: unknown) {
  const e = error as { code?: string; responseCode?: number } | null;
  if (e?.code === "EAUTH") return "SMTP authentication failed";
  if (e?.code === "ETIMEDOUT") return "SMTP connection timed out";
  if (e?.code === "EENVELOPE") return "Sender or recipient rejected";
  if (e?.responseCode && e.responseCode >= 500)
    return "Message rejected by mail server";
  if (e?.responseCode && e.responseCode >= 400)
    return "Mail server temporarily unavailable";
  return "Email delivery failed";
}

export function deliveryState(
  a: {
    sent: bigint | null;
    channel: string | null;
    attempts: number | null;
    next_try: bigint | null;
    last_error: string | null;
  },
  now: number,
) {
  if (a.sent != null) return "Sent";
  if (a.channel !== "Email") return "Disabled";
  const due = Number(a.next_try) <= now;
  if ((a.attempts ?? 0) >= 5) return due ? "Failed" : "Sending";
  if (due) return "Queued";
  if (!a.attempts) return "Scheduled";
  return a.last_error ? "Retry scheduled" : "Sending";
}
