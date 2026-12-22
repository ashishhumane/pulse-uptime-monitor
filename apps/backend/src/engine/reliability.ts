export async function retryProbe<T extends { ok: boolean }>(
  run: () => Promise<T>,
  retries: number,
  wait: (ms: number) => Promise<unknown>,
) {
  let result = await run();
  for (let i = 0; i < retries && !result.ok; i++) {
    await wait(1000 * 2 ** i);
    result = await run();
  }
  return result;
}

export function statusNotice(
  previous: string | null,
  status: string,
  ms: number,
) {
  if (previous === status) return;
  if (status === "Down") return { event: "Down" };
  if (previous === "Down" && (status === "Up" || status === "Degraded"))
    return {
      event: "Recovered",
      detail:
        status === "Degraded" ? "Degraded · " + ms + " ms response" : undefined,
    };
  if (status === "Degraded")
    return { event: "Degraded", detail: ms + " ms response" };
  if (previous === "Degraded" && status === "Up")
    return { event: "Latency recovered" };
}

// Reserve the row before SMTP. A crashed worker leaves a durable retry time.
export function deliveryClaim(id: bigint, attempts: number, now: number) {
  return {
    where: { id, attempts, next_try: { lte: now } },
    data: {
      attempts: { increment: 1 },
      next_try: now + 120000 * 2 ** attempts,
    },
  };
}
