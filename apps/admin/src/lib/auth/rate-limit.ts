/**
 * Basic in-memory login rate limiter (fixed window).
 * Limits failed attempts per IP+email (5), per IP (20) and per email (25) in a 15-minute window. State is per server process and resets on
 * restart — adequate for a single admin instance; see docs/DEVELOPMENT_STATUS.md.
 */
type Bucket = { count: number; resetAt: number };

export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  constructor(private readonly limit: number, private readonly windowMs: number) {}

  /** Returns seconds until the key may try again, or 0 if not blocked. */
  blockedFor(key: string, now = Date.now()): number {
    const b = this.buckets.get(key);
    if (!b || b.resetAt <= now) return 0;
    return b.count >= this.limit ? Math.ceil((b.resetAt - now) / 1000) : 0;
  }

  hit(key: string, now = Date.now()): void {
    const b = this.buckets.get(key);
    if (!b || b.resetAt <= now) this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
    else b.count += 1;
    if (this.buckets.size > 10_000) this.sweep(now);
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  private sweep(now: number) {
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
  }
}

const WINDOW_MS = 15 * 60 * 1000;
const g = globalThis as unknown as { __fkLoginLimiters?: { perAccount: RateLimiter; perIp: RateLimiter; perEmail: RateLimiter } };
export const loginLimiters = (g.__fkLoginLimiters ??= {
  perAccount: new RateLimiter(5, WINDOW_MS),
  perIp: new RateLimiter(20, WINDOW_MS),
  // Caps distributed guessing against one account from many IPs.
  perEmail: new RateLimiter(25, WINDOW_MS),
});
