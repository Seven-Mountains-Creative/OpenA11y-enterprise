import type { NextFunction, Request, Response } from "express";

interface Bucket {
  tokens: number;
  updatedAt: number;
}

export interface RateLimitOptions {
  /** Unique key prefix */
  name: string;
  /** Max requests in the window */
  limit: number;
  /** Window length in ms */
  windowMs: number;
  keyFn?: (req: Request) => string;
}

const stores = new Map<string, Map<string, Bucket>>();

function storeFor(name: string): Map<string, Bucket> {
  let s = stores.get(name);
  if (!s) {
    s = new Map();
    stores.set(name, s);
  }
  return s;
}

/** Test helper — clear all buckets. */
export function resetRateLimitStores(): void {
  stores.clear();
}

/**
 * Simple in-memory token-bucket rate limiter (per process).
 * Suitable for single-node / staging; use Redis-backed limits for multi-replica production.
 */
export function createRateLimiter(opts: RateLimitOptions) {
  const keyFn =
    opts.keyFn ??
    ((req: Request) => `${req.ip ?? "unknown"}:${req.user?.id ?? "anon"}`);

  return function rateLimit(req: Request, res: Response, next: NextFunction) {
    const key = keyFn(req);
    const buckets = storeFor(opts.name);
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { tokens: opts.limit, updatedAt: now };
      buckets.set(key, bucket);
    }
    const elapsed = now - bucket.updatedAt;
    if (elapsed >= opts.windowMs) {
      bucket.tokens = opts.limit;
      bucket.updatedAt = now;
    }
    if (bucket.tokens <= 0) {
      const retryAfter = Math.ceil((opts.windowMs - (now - bucket.updatedAt)) / 1000);
      res.setHeader("Retry-After", String(Math.max(1, retryAfter)));
      res.status(429).json({
        error: "Too many requests",
        limit: opts.name,
        retryAfterSeconds: Math.max(1, retryAfter),
      });
      return;
    }
    bucket.tokens -= 1;
    res.setHeader("X-RateLimit-Limit", String(opts.limit));
    res.setHeader("X-RateLimit-Remaining", String(bucket.tokens));
    next();
  };
}

/** Domain crawl throttle key from URL hostname. */
export function hostnameFromUrl(raw: string): string {
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return "invalid-host";
  }
}
