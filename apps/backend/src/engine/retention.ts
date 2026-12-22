export function retentionDays(value = process.env.RETENTION_DAYS || "30") {
  const days = Number(value);
  if (!Number.isInteger(days) || days < 30 || days > 365)
    throw Error("Set RETENTION_DAYS between 30 and 365");
  return days;
}
export const batchSize = 1000;
export async function pruneProbes(
  days: number,
  remove: (cutoff: number) => Promise<number>,
  now = Date.now(),
) {
  const cutoff = now - days * 86400000;
  let total = 0;
  for (let batch = 0; batch < 10; batch++) {
    const removed = await remove(cutoff);
    total += removed;
    if (removed < batchSize) break;
  }
  return total;
}
