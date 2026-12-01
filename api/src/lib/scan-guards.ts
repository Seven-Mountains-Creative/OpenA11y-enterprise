import type { Request, Response } from "express";
import { validateScanTargetUrl } from "@global-wcag/scanner";
import type { ApiConfig } from "../config.js";
import { hostnameFromUrl } from "../middleware/rate-limit.js";

interface DomainBucket {
  tokens: number;
  updatedAt: number;
}

const domainBuckets = new Map<string, DomainBucket>();

/** Soft per-hostname throttle without writing HTTP responses (safe inside bulk loops). */
export function tryConsumeDomainBudget(cfg: ApiConfig, url: string): boolean {
  const host = hostnameFromUrl(url);
  const now = Date.now();
  const windowMs = 60 * 60_000;
  let bucket = domainBuckets.get(host);
  if (!bucket || now - bucket.updatedAt >= windowMs) {
    bucket = { tokens: cfg.rateLimitDomainPerHour, updatedAt: now };
    domainBuckets.set(host, bucket);
  }
  if (bucket.tokens <= 0) return false;
  bucket.tokens -= 1;
  return true;
}

/** Apply per-hostname crawl submission throttle; writes 429 when blocked. */
export function checkDomainRateLimit(
  cfg: ApiConfig,
  _req: Request,
  res: Response,
  url: string
): boolean {
  if (tryConsumeDomainBudget(cfg, url)) return true;
  res.setHeader("Retry-After", "3600");
  res.status(429).json({
    error: "Too many scan submissions for this domain",
    limit: "domain-crawl",
    host: hostnameFromUrl(url),
  });
  return false;
}

export async function assertSafeTargetUrl(url: string): Promise<
  { ok: true; url: string } | { ok: false; error: string }
> {
  return validateScanTargetUrl(url, { followRedirects: true });
}

export function clampMaxPages(cfg: ApiConfig, maxPages: number | undefined, fallback = 15): number {
  const n = typeof maxPages === "number" ? maxPages : fallback;
  return Math.min(cfg.maxPagesHardCap, Math.max(1, n));
}
