function required(name: string, value: string | undefined, minLen = 1): string {
  const v = value?.trim();
  if (!v || v.length < minLen) {
    throw new Error(`Missing or invalid required env: ${name}`);
  }
  return v;
}

export interface ApiConfig {
  nodeEnv: string;
  isProd: boolean;
  port: number;
  databaseUrl: string;
  redisUrl: string;
  sessionSecret: string;
  corsOrigin: string | undefined;
  cookieName: string;
  cookieSecure: boolean;
  sessionTtlDays: number;
  /** Dev-only: allow unauthenticated scan create when true */
  allowDevOpenAuth: boolean;
  scanQueueName: string;
  pleskSyncQueueName: string;
  /** Max websites that may be bulk-queued for scan in one request. */
  bulkScanMaxBatch: number;
  rateLimitLogin: number;
  rateLimitScan: number;
  rateLimitDomainPerHour: number;
  maxPagesHardCap: number;
  scanRetentionDays: number;
}

export function loadApiConfig(): ApiConfig {
  const nodeEnv = process.env.NODE_ENV ?? "development";
  const isProd = nodeEnv === "production";

  const databaseUrl = process.env.DATABASE_URL;
  const redisUrl = process.env.REDIS_URL;
  const sessionSecret = process.env.SESSION_SECRET;

  if (isProd) {
    required("DATABASE_URL", databaseUrl);
    required("REDIS_URL", redisUrl);
    required("SESSION_SECRET", sessionSecret, 32);
  } else {
    if (!databaseUrl) {
      console.warn("[api] DATABASE_URL unset — auth/job routes will fail until Postgres is available");
    }
    if (!redisUrl) {
      console.warn("[api] REDIS_URL unset — job enqueue will fail until Redis is available");
    }
    if (!sessionSecret || sessionSecret.length < 16) {
      console.warn("[api] SESSION_SECRET missing or short — using insecure dev default");
    }
  }

  const allowDevOpenAuth =
    !isProd && (process.env.ALLOW_DEV_OPEN_AUTH === "1" || process.env.ALLOW_DEV_OPEN_AUTH === "true");

  return {
    nodeEnv,
    isProd,
    port: Number(process.env.API_PORT ?? process.env.PORT ?? 8787),
    databaseUrl: databaseUrl ?? "",
    redisUrl: redisUrl ?? "redis://127.0.0.1:6379",
    sessionSecret: sessionSecret && sessionSecret.length >= 16 ? sessionSecret : "dev-only-insecure-session-secret",
    corsOrigin: process.env.CORS_ORIGIN?.trim() || undefined,
    cookieName: process.env.SESSION_COOKIE_NAME ?? "oa_session",
    cookieSecure: isProd || process.env.COOKIE_SECURE === "1",
    /** Persistent login window (days). Clamped 1–90; default 30 for internal sales/ops use. */
    sessionTtlDays: Math.min(
      90,
      Math.max(1, Number(process.env.SESSION_TTL_DAYS ?? 30) || 30)
    ),
    allowDevOpenAuth,
    scanQueueName: process.env.SCAN_QUEUE_NAME ?? "accessibility-scans",
    pleskSyncQueueName: process.env.PLESK_SYNC_QUEUE_NAME ?? "plesk-sync",
    bulkScanMaxBatch: Math.max(1, Number(process.env.BULK_SCAN_MAX_BATCH ?? 25)),
    rateLimitLogin: Math.max(1, Number(process.env.RATE_LIMIT_LOGIN_PER_15M ?? 30)),
    rateLimitScan: Math.max(1, Number(process.env.RATE_LIMIT_SCAN_PER_HOUR ?? 60)),
    rateLimitDomainPerHour: Math.max(1, Number(process.env.RATE_LIMIT_DOMAIN_PER_HOUR ?? 20)),
    /** City-scale INTERNAL_DEEP; QUICK stays 5 via preset. Override with SCAN_MAX_PAGES_HARD_CAP. */
    maxPagesHardCap: Math.max(1, Number(process.env.SCAN_MAX_PAGES_HARD_CAP ?? 500)),
    scanRetentionDays: Math.max(1, Number(process.env.SCAN_RETENTION_DAYS ?? 365)),
  };
}
