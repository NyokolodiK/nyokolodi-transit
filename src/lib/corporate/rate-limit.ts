/**
 * Small in-memory fixed-window limiter used to slow down magic-link abuse.
 * In serverless environments the window is per instance; the goal is to raise
 * the cost of brute-force/enumeration attempts and avoid accidental floods.
 */
export class FixedWindowRateLimiter {
  private readonly hits = new Map<
    string,
    { count: number; resetAt: number }
  >();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxEntries = 5000
  ) {}

  check(
    key: string,
    now: number = Date.now()
  ): { allowed: boolean; retryAfterSeconds: number } {
    const existing = this.hits.get(key);
    if (!existing || existing.resetAt <= now) {
      if (this.hits.size >= this.maxEntries) this.prune(now);
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (existing.count >= this.limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((existing.resetAt - now) / 1000)
        ),
      };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  reset(): void {
    this.hits.clear();
  }

  private prune(now: number): void {
    for (const [key, entry] of Array.from(this.hits.entries())) {
      if (entry.resetAt <= now) this.hits.delete(key);
    }
    if (this.hits.size >= this.maxEntries) {
      const oldest = this.hits.keys().next().value;
      if (oldest !== undefined) this.hits.delete(oldest);
    }
  }
}
