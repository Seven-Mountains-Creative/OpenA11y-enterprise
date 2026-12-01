import { Router } from "express";
import { prisma, ScanJobStatus } from "@global-wcag/database";
import { Redis } from "ioredis";
import { Queue } from "bullmq";
import type { ApiConfig } from "../config.js";
import { requirePermission } from "../middleware/auth.js";
import { log } from "../lib/log.js";

export function adminRoutes(cfg: ApiConfig): Router {
  const router = Router();

  router.get("/health", requirePermission("admin:system", cfg), async (_req, res) => {
    const checks: Record<string, { ok: boolean; detail?: string }> = {};

    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.database = { ok: true };
    } catch (e) {
      checks.database = { ok: false, detail: e instanceof Error ? e.message : String(e) };
    }

    let redisOk = false;
    let queueDepth: Record<string, number | null> = {
      scans: null,
      pleskSync: null,
      monitoring: null,
    };
    try {
      const redis = new Redis(cfg.redisUrl, {
        maxRetriesPerRequest: 1,
        connectTimeout: 2000,
        lazyConnect: true,
      });
      await redis.connect();
      const pong = await redis.ping();
      redisOk = pong === "PONG";
      checks.redis = { ok: redisOk };
      if (redisOk) {
        const scanQ = new Queue(cfg.scanQueueName, { connection: redis.duplicate() });
        const pleskQ = new Queue(cfg.pleskSyncQueueName, { connection: redis.duplicate() });
        const monQ = new Queue(process.env.MONITORING_QUEUE_NAME ?? "scheduled-monitoring", {
          connection: redis.duplicate(),
        });
        const [sw, pw, mw] = await Promise.all([
          scanQ.getJobCounts("waiting", "active", "delayed", "failed"),
          pleskQ.getJobCounts("waiting", "active", "delayed", "failed"),
          monQ.getJobCounts("waiting", "active", "delayed", "failed"),
        ]);
        queueDepth = {
          scans: (sw.waiting ?? 0) + (sw.active ?? 0) + (sw.delayed ?? 0),
          pleskSync: (pw.waiting ?? 0) + (pw.active ?? 0) + (pw.delayed ?? 0),
          monitoring: (mw.waiting ?? 0) + (mw.active ?? 0) + (mw.delayed ?? 0),
        };
        await Promise.all([scanQ.close(), pleskQ.close(), monQ.close()]);
      }
      await redis.quit().catch(() => {});
    } catch (e) {
      checks.redis = { ok: false, detail: e instanceof Error ? e.message : String(e) };
    }

    const plesk = await prisma.pleskServer.groupBy({
      by: ["connectionStatus"],
      _count: true,
    });
    checks.plesk = {
      ok: true,
      detail: plesk.map((p) => `${p.connectionStatus}:${p._count}`).join(", ") || "no servers",
    };

    const smtpConfigured = Boolean(process.env.SMTP_HOST?.trim());
    checks.email = {
      ok: true,
      detail: smtpConfigured ? "SMTP_HOST set (delivery depends on credentials)" : "console adapter (SMTP_HOST unset)",
    };

    const [
      websites,
      prospects,
      users,
      queued,
      active,
      completed,
      failed,
    ] = await Promise.all([
      prisma.website.count({ where: { archived: false } }),
      prisma.prospect.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.scanJob.count({ where: { status: ScanJobStatus.QUEUED } }),
      prisma.scanJob.count({ where: { status: ScanJobStatus.ACTIVE } }),
      prisma.scanJob.count({ where: { status: ScanJobStatus.COMPLETED } }),
      prisma.scanJob.count({ where: { status: ScanJobStatus.FAILED } }),
    ]);

    const ok = Object.values(checks).every((c) => c.ok);
    res.status(ok ? 200 : 503).json({
      ok,
      service: "open-a11y-admin-health",
      checks,
      counts: {
        websites,
        prospects,
        users,
        scans: { queued, active, completed, failed },
      },
      queueDepth,
      config: {
        workerConcurrencyEnv: process.env.WORKER_CONCURRENCY ?? "1",
        bulkScanMaxBatch: cfg.bulkScanMaxBatch,
        maxPagesHardCap: cfg.maxPagesHardCap,
        scanRetentionDays: cfg.scanRetentionDays,
        rateLimitLogin: cfg.rateLimitLogin,
        rateLimitScan: cfg.rateLimitScan,
        rateLimitDomainPerHour: cfg.rateLimitDomainPerHour,
        allowDevOpenAuth: cfg.allowDevOpenAuth,
        note: "Concurrency/retention are env-driven; changing them requires process restart.",
      },
    });
  });

  router.get("/audit", requirePermission("admin:system", cfg), async (req, res) => {
    const take = Math.min(200, Math.max(1, Number(req.query.limit ?? 50)));
    const action = typeof req.query.action === "string" ? req.query.action : undefined;
    const logs = await prisma.auditLog.findMany({
      where: action ? { action } : undefined,
      orderBy: { createdAt: "desc" },
      take,
    });
    res.json({ logs });
  });

  router.get("/config", requirePermission("admin:system", cfg), (_req, res) => {
    res.json({
      envDriven: {
        WORKER_CONCURRENCY: process.env.WORKER_CONCURRENCY ?? "1",
        BULK_SCAN_MAX_BATCH: cfg.bulkScanMaxBatch,
        SCAN_MAX_PAGES_HARD_CAP: cfg.maxPagesHardCap,
        SCAN_RETENTION_DAYS: cfg.scanRetentionDays,
        MONITORING_MAX_SITES_PER_TICK: process.env.MONITORING_MAX_SITES_PER_TICK ?? "10",
        RATE_LIMIT_LOGIN_PER_15M: cfg.rateLimitLogin,
        RATE_LIMIT_SCAN_PER_HOUR: cfg.rateLimitScan,
        RATE_LIMIT_DOMAIN_PER_HOUR: cfg.rateLimitDomainPerHour,
      },
      disclaimer: "These knobs are configuration surfaces — apply via env/restart, not silent UI mutation.",
    });
    log("info", "admin_config_viewed");
  });

  return router;
}
