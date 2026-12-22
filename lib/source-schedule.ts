export interface FetchIntervalState {
  lastFetchedAt: Date | null;
  fetchIntervalMinutes: number;
}

export function isSourceDue(source: FetchIntervalState, now = new Date()) {
  if (!source.lastFetchedAt) return true;
  const intervalMs = Math.max(1, source.fetchIntervalMinutes) * 60_000;
  return now.getTime() - source.lastFetchedAt.getTime() >= intervalMs;
}
