// Reads are safe to retry; never automatically repeat non-idempotent game writes.
export const jitter = (base, spread = 1000) => base + Math.random() * spread;
export function isTransient(error) {
  const code = String(error?.code || "");
  const status = Number(error?.status || error?.statusCode || 0);
  return (status === 0 && !code && /fetch|network|timeout|load failed|aborted|connection/i.test(String(error?.message || error || ""))) ||
    status === 408 || status === 429 || status >= 500 ||
    /^(57014|PGRST00[0-3]|53300|57P0[123]|08...|AuthRetryableFetchError)$/.test(code) ||
    /failed to fetch|network|load failed|timeout|timed out|abort|connection pool|504|503|502|544|gateway/i.test(String(error?.message || error || ""));
}
export const retryDelay = (failures, base = 1500) => jitter(Math.min(30000, base * 2 ** Math.min(failures, 4)), 1500);
export function timedQuery(query, ms = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return Promise.resolve(query.abortSignal(controller.signal)).finally(() => clearTimeout(timer));
}
export function gamePollDelay(state, failures, now, offset = 0) {
  if (failures) return retryDelay(failures, 2000);
  const live = state?.event?.status === "live";
  const round = state?.round?.status === "live" && Date.parse(state.round.ends_at) > now + offset;
  const tombola = ["waiting","live"].includes(state?.tombola?.status);
  return jitter(live && (round || tombola) ? 2500 : live ? 4500 : 10000, 2000);
}
export function mergeGameSnapshot(previous, next) {
  const same = previous?.event?.id && previous.event.id === next?.event?.id;
  return { ...next, leaderboard: next.leaderboard ?? (same ? previous.leaderboard : []) ?? [] };
}
