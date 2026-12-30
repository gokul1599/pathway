export interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_REQUESTS = 15;
const MAX_TRACKED_KEYS = 5_000;

export class InMemoryRateLimiter {
  private readonly store = new Map<string, RateLimitEntry>();
  private readonly windowMs: number;
  private readonly maxRequests: number;

  constructor(options?: { windowMs?: number; maxRequests?: number }) {
    this.windowMs = options?.windowMs ?? DEFAULT_WINDOW_MS;
    this.maxRequests = options?.maxRequests ?? DEFAULT_MAX_REQUESTS;
  }

  public check(key: string, now = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
    // Prevent unbounded growth if many distinct IPs hit a self-hosted instance.
    if (this.store.size >= MAX_TRACKED_KEYS && !this.store.has(key)) {
      for (const [k, entry] of this.store.entries()) {
        if (entry.resetAt <= now) {
          this.store.delete(k);
        }
      }
      if (this.store.size >= MAX_TRACKED_KEYS) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey !== undefined) {
          this.store.delete(oldestKey);
        }
      }
    }

    const existing = this.store.get(key);
    if (!existing || existing.resetAt <= now) {
      this.store.set(key, { count: 1, resetAt: now + this.windowMs });
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (existing.count >= this.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      return { allowed: false, retryAfterSeconds };
    }

    existing.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  public reset(): void {
    this.store.clear();
  }
}

export class ConcurrencyLimiter {
  private active = 0;
  private readonly maxConcurrent: number;

  constructor(maxConcurrent = 4) {
    this.maxConcurrent = maxConcurrent;
  }

  public tryAcquire(): boolean {
    if (this.active >= this.maxConcurrent) {
      return false;
    }
    this.active += 1;
    return true;
  }

  public release(): void {
    if (this.active > 0) {
      this.active -= 1;
    }
  }

  public getActiveCount(): number {
    return this.active;
  }
}
