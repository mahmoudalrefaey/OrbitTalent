/**
 * Capped polling for react-query's refetchInterval. Polls while `busy` is true, slowing
 * down over time, and stops after `maxMs` so a stuck job can't poll forever. The clock
 * restarts when the work finishes or when resetPolling() is called (e.g. after an upload).
 */
const started = new Map<string, number>();

export function pollEvery(key: string, busy: boolean, maxMs = 10 * 60_000): number | false {
  if (!busy) {
    started.delete(key);
    return false;
  }
  const t0 = started.get(key) ?? Date.now();
  started.set(key, t0);
  const elapsed = Date.now() - t0;
  if (elapsed > maxMs) return false;
  return elapsed < 60_000 ? 2000 : elapsed < 3 * 60_000 ? 5000 : 15_000;
}

export function resetPolling(key: string) {
  started.delete(key);
}
