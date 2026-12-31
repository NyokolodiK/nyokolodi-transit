const attempts = new Map<string, number[]>();

const LOGIN_LIMIT = 8;
const LOGIN_WINDOW_MS = 5 * 60_000;

export function isDispatchLoginRateLimited(
  key: string,
  now: number = Date.now()
): boolean {
  const recent = (attempts.get(key) ?? []).filter(
    (time) => now - time < LOGIN_WINDOW_MS
  );
  if (recent.length >= LOGIN_LIMIT) {
    attempts.set(key, recent);
    return true;
  }
  recent.push(now);
  attempts.set(key, recent);
  if (attempts.size > 2000) attempts.clear();
  return false;
}

export function resetDispatchLoginRateLimit(): void {
  attempts.clear();
}
