import { Router } from "express";
import { prisma, ScanJobStatus, type Prisma } from "@global-wcag/database";
import { ensureStoredPdf, type ReportKind } from "@global-wcag/reporting";
import type { ScanReport } from "@global-wcag/shared";
import { validateScanTargetUrl } from "@global-wcag/scanner";
import { can } from "../auth/permissions.js";
import type { ApiConfig } from "../config.js";
import { requirePermission } from "../middleware/auth.js";
import { writeAudit } from "../lib/audit.js";
import { checkDomainRateLimit, clampMaxPages } from "../lib/scan-guards.js";
import { findOrCreateWebsiteForUrl } from "../lib/website-resolve.js";
import { enqueueScanJob } from "../queue/scan-queue.js";
import { z } from "zod";
import { loadStoredSrPreview } from "./sr-preview.js";

const createScanSchema = z.object({
  url: z.string().min(1),
  websiteId: z.string().optional(),
  websiteName: z.string().max(200).optional(),
  captureScreenshots: z.boolean().optional(),
  userAgent: z.string().max(500).optional(),
  extraHeaders: z.record(z.string()).optional(),
  navigationWaitUntil: z.enum(["commit", "domcontentloaded", "load", "networkidle"]).optional(),
  navigationTimeoutMs: z.number().optional(),
  reloadTimeoutMs: z.number().optional(),
  pleskInterstitialBypass: z.boolean().optional(),
  pleskTrustTechnicalDomain: z.boolean().optional(),
  crawlSite: z.boolean().optional(),
  maxPages: z.number().optional(),
  followInPageLinks: z.boolean().optional(),
  crawlSamplePerDuplicatePattern: z.number().optional(),
});

function canReadJob(
  user: Express.Request["user"],
  job: { requestedById: string | null; prospect?: { ownerId: string | null } | null }
): boolean {
  if (!user) return false;
  if (user.id === "dev-open-auth") return true;
  if (can(user.role, "scan:read_all")) return true;
  if (job.requestedById === user.id && can(user.role, "scan:read")) return true;
  /** Sales PDF/report: owning the linked prospect is enough (same job as sales portal). */
  if (
    job.prospect?.ownerId === user.id &&
    can(user.role, "sales:opportunity") &&
    can(user.role, "report:read")
  ) {
    return true;
  }
  return false;
}

function listWhere(user: NonNullable<Express.Request["user"]>): Prisma.ScanJobWhereInput {
  if (user.id === "dev-open-auth" || can(user.role, "scan:read_all")) {
    return {};
  }
  return { requestedById: user.id };
}

export function scanRoutes(cfg: ApiConfig): Router {
  const router = Router();

  router.post("/", requirePermission("scan:create", cfg), async (req, res) => {
    const parsed = createScanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid scan payload", details: parsed.error.flatten() });
      return;
    }

    const validated = await validateScanTargetUrl(parsed.data.url, { followRedirects: true });
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    if (!checkDomainRateLimit(cfg, req, res, validated.url)) {
      return;
    }

    let websiteId = parsed.data.websiteId;
    if (!websiteId) {
      // Reuse canonical domain Website so rescans do not spawn duplicate monitoring rows.
      const { website } = await findOrCreateWebsiteForUrl(validated.url, {
        name: parsed.data.websiteName ?? undefined,
      });
      websiteId = website.id;
    } else {
      const existing = await prisma.website.findUnique({ where: { id: websiteId } });
      if (!existing) {
        res.status(404).json({ error: "Website not found" });
        return;
      }
    }

    const { url: _u, websiteId: _w, websiteName: _n, ...scanOpts } = parsed.data;
    if (typeof scanOpts.maxPages === "number") {
      scanOpts.maxPages = clampMaxPages(cfg, scanOpts.maxPages);
    }
    const configJson = { url: validated.url, ...scanOpts };

    const requestedById = req.user?.id === "dev-open-auth" ? null : req.user?.id ?? null;

    const job = await prisma.scanJob.create({
      data: {
        status: ScanJobStatus.QUEUED,
        targetUrl: validated.url,
        websiteId,
        requestedById,
        configJson,
        progressMessage: "Queued",
        progressPhase: "init",
      },
    });

    try {
      const bullJobId = await enqueueScanJob(cfg, job.id);
      await prisma.scanJob.update({
        where: { id: job.id },
        data: { bullJobId },
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await prisma.scanJob.update({
        where: { id: job.id },
        data: {
          status: ScanJobStatus.FAILED,
          errorMessage: `Failed to enqueue: ${message}`,
          completedAt: new Date(),
        },
      });
      res.status(503).json({ error: "Queue unavailable", detail: message, jobId: job.id });
      return;
    }

    await writeAudit({
      action: "scan.create",
      req,
      targetType: "scanJob",
      targetId: job.id,
      meta: { websiteId, host: new URL(validated.url).hostname },
    });

    res.status(202).json({
      jobId: job.id,
      status: ScanJobStatus.QUEUED,
      targetUrl: job.targetUrl,
      websiteId,
      eventsUrl: `/api/v1/scans/${job.id}/events`,
      statusUrl: `/api/v1/scans/${job.id}`,
    });
  });

  router.get("/", requirePermission("scan:read", cfg), async (req, res) => {
    const take = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
    const jobs = await prisma.scanJob.findMany({
      where: listWhere(req.user!),
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        status: true,
        targetUrl: true,
        progressPhase: true,
        progressMessage: true,
        createdAt: true,
        completedAt: true,
        errorMessage: true,
        report: { select: { id: true, scanId: true, issueCount: true, score: true } },
      },
    });
    res.json({ jobs });
  });

  router.get("/:jobId", requirePermission("scan:read", cfg), async (req, res) => {
    const job = await prisma.scanJob.findUnique({
      where: { id: req.params.jobId },
      include: {
        report: {
          select: {
            id: true,
            scanId: true,
            issueCount: true,
            score: true,
            scoreVersion: true,
            storagePath: true,
            executivePdfKey: true,
            technicalPdfKey: true,
            emailStatus: true,
            deliveredAt: true,
            createdAt: true,
          },
        },
        comparisonAsCurrent: true,
      },
    });
    if (!job || !canReadJob(req.user, job)) {
      res.status(404).json({ error: "Scan job not found" });
      return;
    }
    res.json({
      id: job.id,
      status: job.status,
      targetUrl: job.targetUrl,
      websiteId: job.websiteId,
      config: job.configJson,
      progressPhase: job.progressPhase,
      progressMessage: job.progressMessage,
      progress: job.progressJson,
      errorMessage: job.errorMessage,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
      createdAt: job.createdAt,
      report: job.report,
      comparison: job.comparisonAsCurrent,
      downloads: job.report
        ? {
            json: `/api/v1/scans/${job.id}/report`,
            executivePdf: job.report.executivePdfKey
              ? `/api/v1/scans/${job.id}/reports/executive.pdf`
              : null,
            technicalPdf: job.report.technicalPdfKey
              ? `/api/v1/scans/${job.id}/reports/technical.pdf`
              : null,
          }
        : null,
    });
  });

  router.get("/:jobId/report", requirePermission("report:read", cfg), async (req, res) => {
    const job = await prisma.scanJob.findUnique({
      where: { id: req.params.jobId },
      include: {
        report: true,
        prospect: { select: { ownerId: true } },
      },
    });
    if (!job || !canReadJob(req.user, job) || !job.report) {
      res.status(404).json({ error: "Report not found" });
      return;
    }
    res.json(job.report.reportJson);
  });

  /** Screen reader preview from stored accessibilityTreePreview evidence. */
  router.get("/:jobId/sr-preview", requirePermission("report:read", cfg), async (req, res) => {
    const loaded = await loadStoredSrPreview(req.params.jobId, req.user);
    if (!loaded.preview) {
      res.status(loaded.status ?? 404).json({ error: loaded.error ?? "Not found" });
      return;
    }
    res.json(loaded.preview);
  });

  async function sendStoredPdf(
    req: import("express").Request,
    res: import("express").Response,
    kind: ReportKind
  ) {
    const job = await prisma.scanJob.findUnique({
      where: { id: req.params.jobId },
      include: {
        report: true,
        prospect: { select: { ownerId: true } },
      },
    });
    if (!job || !canReadJob(req.user, job) || !job.report) {
      res.status(404).json({ error: "Report not found" });
      return;
    }
    if (!can(req.user!.role, "report:read") && req.user!.id !== "dev-open-auth") {
      res.status(403).json({ error: "Missing permission: report:read" });
      return;
    }
    const storedKey =
      kind === "executive" ? job.report.executivePdfKey : job.report.technicalPdfKey;
    if (!storedKey && !job.report.reportJson) {
      res.status(404).json({ error: `${kind} PDF not ready yet` });
      return;
    }
    try {
      const report = job.report.reportJson as unknown as ScanReport;
      const { buffer: buf, regenerated } = await ensureStoredPdf({
        scanJobId: job.id,
        kind,
        report,
        /** Always rebuild so executive/technical template updates reach downloads. */
        force: true,
      });
      await writeAudit({
        action: "scan.report_download",
        req,
        targetType: "scanJob",
        targetId: job.id,
        meta: { kind, regenerated },
      });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="opena11y-${kind}-${job.id}.pdf"`
      );
      res.send(buf);
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
    }
  }

  router.get("/:jobId/reports/executive.pdf", requirePermission("report:read", cfg), (req, res) => {
    void sendStoredPdf(req, res, "executive");
  });

  router.get("/:jobId/reports/technical.pdf", requirePermission("report:read", cfg), (req, res) => {
    void sendStoredPdf(req, res, "technical");
  });

  /**
   * SSE progress stream — client may disconnect; job continues in worker.
   * Falls back to polling GET /:jobId if EventSource unavailable.
   */
  router.get("/:jobId/events", requirePermission("scan:read", cfg), async (req, res) => {
    const job = await prisma.scanJob.findUnique({ where: { id: req.params.jobId } });
    if (!job || !canReadJob(req.user, job)) {
      res.status(404).json({ error: "Scan job not found" });
      return;
    }

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof res.flushHeaders === "function") {
      res.flushHeaders();
    }

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    send("status", {
      id: job.id,
      status: job.status,
      progressPhase: job.progressPhase,
      progressMessage: job.progressMessage,
      progress: job.progressJson,
    });

    let lastUpdated = job.updatedAt.getTime();
    const timer = setInterval(() => {
      void (async () => {
        try {
          const fresh = await prisma.scanJob.findUnique({
            where: { id: job.id },
            include: {
              report: { select: { id: true, scanId: true, issueCount: true, score: true } },
            },
          });
          if (!fresh) {
            send("error", { message: "Job missing" });
            clearInterval(timer);
            res.end();
            return;
          }
          if (fresh.updatedAt.getTime() !== lastUpdated) {
            lastUpdated = fresh.updatedAt.getTime();
            send("progress", {
              id: fresh.id,
              status: fresh.status,
              progressPhase: fresh.progressPhase,
              progressMessage: fresh.progressMessage,
              progress: fresh.progressJson,
              errorMessage: fresh.errorMessage,
            });
          }
          if (
            fresh.status === ScanJobStatus.COMPLETED ||
            fresh.status === ScanJobStatus.FAILED ||
            fresh.status === ScanJobStatus.CANCELLED
          ) {
            send("complete", {
              id: fresh.id,
              status: fresh.status,
              report: fresh.report,
              errorMessage: fresh.errorMessage,
            });
            clearInterval(timer);
            res.end();
          }
        } catch (e) {
          send("error", { message: e instanceof Error ? e.message : String(e) });
          clearInterval(timer);
          res.end();
        }
      })();
    }, 1000);

    req.on("close", () => {
      clearInterval(timer);
    });
  });

  return router;
}
