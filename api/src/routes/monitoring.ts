import { Router } from "express";
import {
  FindingWorkflowStatus,
  prisma,
  ScanFrequency,
  ScanJobStatus,
} from "@global-wcag/database";
import {
  canCancelScanJob,
  frequencyIntervalMinutes,
  IN_FLIGHT_SCAN_STATUSES,
  nextRunWithOffset,
  SCAN_FREQUENCIES,
  type ScanFrequencyId,
} from "@global-wcag/shared";
import { z } from "zod";
import type { ApiConfig } from "../config.js";
import { writeAudit } from "../lib/audit.js";
import { assertSafeTargetUrl, checkDomainRateLimit, clampMaxPages } from "../lib/scan-guards.js";
import { consolidateDuplicateWebsites } from "../lib/website-resolve.js";
import { requirePermission } from "../middleware/auth.js";
import { enqueueScanJob, removeQueuedScanJob } from "../queue/scan-queue.js";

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

  /** Portfolio signals — real DB aggregates for admins/devs. Read-only (no domain merges). */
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

    const inFlightByWebsite = new Map<string, { id: string; status: ScanJobStatus }>();
    if (topAttention.length) {
      const inFlightJobs = await prisma.scanJob.findMany({
        where: {
          websiteId: { in: topAttention.map((s) => s.id) },
          status: { in: [...IN_FLIGHT_SCAN_STATUSES] as ScanJobStatus[] },
        },
        select: { id: true, status: true, websiteId: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      });
      for (const job of inFlightJobs) {
        if (!job.websiteId || inFlightByWebsite.has(job.websiteId)) continue;
        inFlightByWebsite.set(job.websiteId, { id: job.id, status: job.status });
      }
    }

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
      topAttention: topAttention.map((s) => ({
        ...s,
        inFlightScan: inFlightByWebsite.get(s.id) ?? null,
      })),
      disclaimer:
        "Portfolio signals are operational heuristics for developers — not legal conformance scores.",
      frequencies: SCAN_FREQUENCIES,
    });
  });

  /**
   * Merge duplicate www/apex Website rows. Mutating — manage-only + CSRF-covered POST.
   * Do not invoke from GET /portfolio (read roles / CSRF-safe GET must not archive sites).
   */
  router.post(
    "/consolidate-domains",
    requirePermission("monitoring:manage", cfg),
    async (req, res) => {
      const result = await consolidateDuplicateWebsites();
      await writeAudit({
        action: "monitoring.consolidate_domains",
        req,
        targetType: "website",
        meta: {
          groupsChecked: result.groupsChecked,
          duplicatesMerged: result.duplicatesMerged,
          survivors: result.survivors,
        },
      });
      res.json(result);
    }
  );

  router.get("/websites/:websiteId", requirePermission("monitoring:read", cfg), async (req, res) => {
    const site = await prisma.website.findUnique({
      where: { id: req.params.websiteId },
      include: {
        monitoringConfig: true,
        comparisons: { orderBy: { createdAt: "desc" }, take: 10 },
        scanJobs: {
          orderBy: { createdAt: "desc" },
          take: 25,
          select: {
            id: true,
            status: true,
            targetUrl: true,
            createdAt: true,
            completedAt: true,
            progressMessage: true,
            report: { select: { score: true, issueCount: true } },
          },
        },
      },
    });
    if (!site) {
      res.status(404).json({ error: "Website not found" });
      return;
    }
    res.json({ website: site, scanHistory: site.scanJobs });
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

      // Serialize create against concurrent run-now / scheduler races for this website.
      const created = await prisma.$transaction(async (tx) => {
        const inFlight = await tx.scanJob.findFirst({
          where: {
            websiteId: site.id,
            status: { in: [...IN_FLIGHT_SCAN_STATUSES] as ScanJobStatus[] },
          },
          select: { id: true, status: true },
          orderBy: { createdAt: "desc" },
        });
        if (inFlight) {
          return { kind: "conflict" as const, inFlight };
        }
        const job = await tx.scanJob.create({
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
        return { kind: "created" as const, job };
      });

      if (created.kind === "conflict") {
        res.status(409).json({
          error: "A scan is already queued or running for this domain",
          jobId: created.inFlight.id,
          status: created.inFlight.status,
        });
        return;
      }

      const job = created.job;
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

  /**
   * Cancel a QUEUED scan for a website. ACTIVE jobs cannot be cancelled here —
   * the worker may already be running the crawl.
   */
  router.post(
    "/websites/:websiteId/scan-jobs/:jobId/cancel",
    requirePermission("monitoring:manage", cfg),
    async (req, res) => {
      const job = await prisma.scanJob.findFirst({
        where: {
          id: req.params.jobId,
          websiteId: req.params.websiteId,
        },
        select: { id: true, status: true, bullJobId: true, websiteId: true },
      });
      if (!job) {
        res.status(404).json({ error: "Scan job not found for this website" });
        return;
      }
      if (!canCancelScanJob(job.status)) {
        res.status(409).json({
          error:
            job.status === ScanJobStatus.ACTIVE
              ? "Active scans cannot be cancelled from Monitoring"
              : `Cannot cancel a scan in status ${job.status}`,
          jobId: job.id,
          status: job.status,
        });
        return;
      }

      // Conditional update: if the worker flipped QUEUED → ACTIVE, do not cancel.
      const cancelled = await prisma.scanJob.updateMany({
        where: { id: job.id, status: ScanJobStatus.QUEUED },
        data: {
          status: ScanJobStatus.CANCELLED,
          completedAt: new Date(),
          progressPhase: "cancelled",
          progressMessage: "Cancelled from Monitoring",
        },
      });
      if (cancelled.count === 0) {
        const fresh = await prisma.scanJob.findUnique({
          where: { id: job.id },
          select: { id: true, status: true },
        });
        res.status(409).json({
          error:
            fresh?.status === ScanJobStatus.ACTIVE
              ? "Active scans cannot be cancelled from Monitoring"
              : `Cannot cancel a scan in status ${fresh?.status ?? "unknown"}`,
          jobId: job.id,
          status: fresh?.status,
        });
        return;
      }

      const queueJobId = job.bullJobId ?? job.id;
      await removeQueuedScanJob(cfg, queueJobId);

      await writeAudit({
        action: "monitoring.cancel",
        req,
        targetType: "scanJob",
        targetId: job.id,
        meta: { websiteId: job.websiteId },
      });

      res.json({ jobId: job.id, status: ScanJobStatus.CANCELLED });
    }
  );

  return router;
}
