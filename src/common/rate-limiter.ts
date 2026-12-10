import { HttpException, HttpStatus } from '@nestjs/common';

type Bucket = {
  timestamps: number[];
};

const buckets = new Map<string, Bucket>();

/**
 * Lightweight sliding-window in-memory rate limiter for auth endpoints.
 * Keeps registration, login, OTP, and password-reset endpoints safe against
 * brute-force abuse without requiring an external Redis dependency.
 */
export function enforceRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  message = 'Too many attempts. Please wait a few minutes and try again.',
): void {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = buckets.get(key);

  if (!existing) {
    buckets.set(key, { timestamps: [now] });
    return;
  }

  existing.timestamps = existing.timestamps.filter((ts) => ts > cutoff);
  if (existing.timestamps.length >= maxRequests) {
    throw new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);
  }

  existing.timestamps.push(now);

  // Opportunistic cleanup so the map never grows unboundedly
  if (buckets.size > 5000) {
    for (const [k, b] of buckets.entries()) {
      if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1]! < cutoff) {
        buckets.delete(k);
      }
    }
  }
}

