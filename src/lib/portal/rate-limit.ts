const attempts = new Map<string, number[]>();

export const LOOKUP_RATE_LIMIT = 10;
export const LOOKUP_RATE_WINDOW_MS = 60_000;
const MAX_KEYS = 5000;

/**
 * Lightweight in-memory rate limiter for portal lookups (per server instance).
 * Booking references plus contact matching are already hard to guess; this
 * adds friction against scripted enumeration.
 */
export function isPortalLookupRateLimited(
  key: string,
  now: number = Date.now()
): boolean {
  const recent = (attempts.get(key) ?? []).filter(
    (time) => now - time < LOOKUP_RATE_WINDOW_MS
  );
  if (recent.length >= LOOKUP_RATE_LIMIT) {
    attempts.set(key, recent);
    return true;
  }
  recent.push(now);
  attempts.set(key, recent);
  if (attempts.size > MAX_KEYS) attempts.clear();
  return false;
}

export function resetPortalLookupRateLimit(): void {
  attempts.clear();
}
