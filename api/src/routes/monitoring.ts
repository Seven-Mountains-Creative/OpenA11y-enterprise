import { Router } from "express";
import {
  FindingWorkflowStatus,
  prisma,
  ScanFrequency,
  ScanJobStatus,
} from "@global-wcag/database";
import {
  frequencyIntervalMinutes,
  nextRunWithOffset,
  SCAN_FREQUENCIES,
  type ScanFrequencyId,
} from "@global-wcag/shared";
import { z } from "zod";
import type { ApiConfig } from "../config.js";
import { writeAudit } from "../lib/audit.js";
import { assertSafeTargetUrl, checkDomainRateLimit, clampMaxPages } from "../lib/scan-guards.js";
import { requirePermission } from "../middleware/auth.js";
import { enqueueScanJob } from "../queue/scan-queue.js";

const freqSchema = z.enum([
  "MANUAL",
  "DAILY",
  "WEEKLY",
  "BIWEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "CUSTOM",
]);

const upsertMonitorSchema = z.object({
  enabled: z.boolean(),
  frequency: freqSchema.default("WEEKLY"),
  maxPages: z.number().int().min(1).max(100).optional(),
  crawlSite: z.boolean().optional(),
  randomizedOffsetMinutes: z.number().int().min(0).max(720).optional(),
  dailyScanBudget: z.number().int().min(1).max(10).optional(),
  customCron: z.string().max(100).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export function monitoringRoutes(cfg: ApiConfig): Router {
  const router = Router();

  /** Portfolio signals — real DB aggregates for admins/devs. */
  router.get("/portfolio", requirePermission("monitoring:read", cfg), async (_req, res) => {
    const [
      monitoredSites,
      dueSoon,
      needingAttention,
      openFindings,
      pendingVerification,
      recentRegressions,
      methodologyDriftComparisons,
    ] = await Promise.all([
      prisma.website.count({ where: { archived: false, monitoringEnabled: true } }),
      prisma.website.count({
        where: {
          archived: false,
          monitoringEnabled: true,
          nextScanAt: { lte: new Date(Date.now() + 24 * 3600_000) },
        },
      }),
      prisma.website.count({
        where: {
          archived: false,
          OR: [{ openFindingCount: { gt: 0 } }, { lastRegressionCount: { gt: 0 } }],
        },
      }),
      prisma.accessibilityFinding.count({
        where: {
          status: {
            in: [
              FindingWorkflowStatus.OPEN,
              FindingWorkflowStatus.IN_REVIEW,
              FindingWorkflowStatus.ASSIGNED,
              FindingWorkflowStatus.REMEDIATION_IN_PROGRESS,
              FindingWorkflowStatus.PENDING_VERIFICATION,
            ],
          },
        },
      }),
      prisma.accessibilityFinding.count({
        where: { status: FindingWorkflowStatus.PENDING_VERIFICATION },
      }),
      prisma.website.count({
        where: { archived: false, lastRegressionCount: { gt: 0 } },
      }),
      prisma.scanComparison.count({
        where: { methodologyDrift: true, createdAt: { gte: new Date(Date.now() - 30 * 86400_000) } },
      }),
    ]);

    const topAttention = await prisma.website.findMany({
      where: {
        archived: false,
        OR: [{ openFindingCount: { gt: 0 } }, { lastRegressionCount: { gt: 0 } }],
      },
      orderBy: [{ openFindingCount: "desc" }, { lastRegressionCount: "desc" }],
      take: 15,
      select: {
        id: true,
        domainName: true,
        name: true,
        baseUrl: true,
        openFindingCount: true,
        lastRegressionCount: true,
        lastHealthScore: true,
        monitoringEnabled: true,
        nextScanAt: true,
        lastScanAt: true,
      },
    });

    res.json({
      summary: {
        monitoredSites,
        dueSoon,
        needingAttention,
        openFindings,
        pendingVerification,
        recentRegressions,
        methodologyDriftComparisons30d: methodologyDriftComparisons,
      },
      topAttention,
      disclaimer:
        "Portfolio signals are operational heuristics for developers — not legal conformance scores.",
      frequencies: SCAN_FREQUENCIES,
    });
  });

  router.get("/websites/:websiteId", requirePermission("monitoring:read", cfg), async (req, res) => {
    const site = await prisma.website.findUnique({
      where: { id: req.params.websiteId },
      include: {
        monitoringConfig: true,
        comparisons: { orderBy: { createdAt: "desc" }, take: 10 },
      },
    });
    if (!site) {
      res.status(404).json({ error: "Website not found" });
      return;
    }
    res.json({ website: site });
  });

  router.put(
    "/websites/:websiteId",
    requirePermission("monitoring:manage", cfg),
    async (req, res) => {
      const parsed = upsertMonitorSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid monitoring config", details: parsed.error.flatten() });
        return;
      }
      const site = await prisma.website.findUnique({ where: { id: req.params.websiteId } });
      if (!site) {
        res.status(404).json({ error: "Website not found" });
        return;
      }
      const d = parsed.data;
      const freq = d.frequency as ScanFrequencyId;
      const interval = frequencyIntervalMinutes(freq);
      const offset = d.randomizedOffsetMinutes ?? 90;
      const nextScanAt =
        d.enabled && interval ? nextRunWithOffset(new Date(), interval, offset) : null;

      const [website, monitoringConfig] = await prisma.$transaction(async (tx) => {
        const w = await tx.website.update({
          where: { id: site.id },
          data: {
            monitoringEnabled: d.enabled,
            scanFrequency: d.frequency as ScanFrequency,
            nextScanAt,
          },
        });
        const mc = await tx.websiteMonitoringConfig.upsert({
          where: { websiteId: site.id },
          create: {
            websiteId: site.id,
            enabled: d.enabled,
            frequency: d.frequency as ScanFrequency,
            maxPages: d.maxPages ?? 15,
            crawlSite: d.crawlSite ?? true,
            randomizedOffsetMinutes: offset,
            dailyScanBudget: d.dailyScanBudget ?? 1,
            customCron: d.customCron ?? null,
            notes: d.notes ?? null,
          },
          update: {
            enabled: d.enabled,
            frequency: d.frequency as ScanFrequency,
            maxPages: d.maxPages,
            crawlSite: d.crawlSite,
            randomizedOffsetMinutes: d.randomizedOffsetMinutes,
            dailyScanBudget: d.dailyScanBudget,
            customCron: d.customCron === null ? null : d.customCron,
            notes: d.notes === null ? null : d.notes,
          },
        });
        return [w, mc];
      });

      await writeAudit({
        action: "monitoring.config",
        req,
        targetType: "website",
        targetId: site.id,
        meta: { enabled: d.enabled, frequency: d.frequency },
      });
      res.json({
        website,
        monitoringConfig,
        note: "Platform never modifies client websites; monitoring only queues read-only scans.",
      });
    }
  );

  router.get(
    "/comparisons/:scanJobId",
    requirePermission("monitoring:read", cfg),
    async (req, res) => {
      const comparison = await prisma.scanComparison.findUnique({
        where: { currentScanJobId: req.params.scanJobId },
      });
      if (!comparison) {
        res.status(404).json({ error: "No comparison for this scan (baseline may be missing)" });
        return;
      }
      res.json({ comparison });
    }
  );

  router.post(
    "/websites/:websiteId/run-now",
    requirePermission("monitoring:manage", cfg),
    async (req, res) => {
      const site = await prisma.website.findUnique({
        where: { id: req.params.websiteId },
        include: { monitoringConfig: true },
      });
      if (!site) {
        res.status(404).json({ error: "Website not found" });
        return;
      }
      const validated = await assertSafeTargetUrl(site.baseUrl);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      if (!checkDomainRateLimit(cfg, req, res, validated.url)) {
        return;
      }
      const maxPages = clampMaxPages(
        cfg,
        site.monitoringConfig?.maxPages ?? Math.min(cfg.bulkScanMaxBatch, 15)
      );
      const job = await prisma.scanJob.create({
        data: {
          status: ScanJobStatus.QUEUED,
          targetUrl: validated.url,
          websiteId: site.id,
          requestedById: req.user?.id === "dev-open-auth" ? null : req.user?.id ?? null,
          configJson: {
            url: validated.url,
            crawlSite: site.monitoringConfig?.crawlSite ?? true,
            maxPages,
            source: "monitoring-run-now",
          },
          progressMessage: "Queued (manual monitoring run)",
          progressPhase: "init",
        },
      });
      try {
        const bullJobId = await enqueueScanJob(cfg, job.id);
        await prisma.scanJob.update({ where: { id: job.id }, data: { bullJobId } });
        await writeAudit({
          action: "monitoring.run",
          req,
          targetType: "scanJob",
          targetId: job.id,
          meta: { websiteId: site.id },
        });
        res.status(202).json({ jobId: job.id, status: ScanJobStatus.QUEUED });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        await prisma.scanJob.update({
          where: { id: job.id },
          data: { status: ScanJobStatus.FAILED, errorMessage: message, completedAt: new Date() },
        });
        res.status(503).json({ error: "Queue unavailable", detail: message });
      }
    }
  );

  return router;
}
