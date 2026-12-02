import { Router } from "express";
import {
  OpportunityStatus,
  Prisma,
  prisma,
  ScanJobStatus,
} from "@global-wcag/database";
import { validateScanTargetUrl } from "@global-wcag/scanner";
import {
  ACCESSIBILITY_STANDARDS,
  OPPORTUNITY_STATUSES,
  SCAN_PRESET_META,
  SCAN_PRESETS,
  SCORE_VERSION,
  buildSalesScanBrief,
  recommendationsFromReport,
  type AccessibilityStandard,
  type OpportunityStatus as OppStatus,
  type ScanPresetId,
  type ScanReport,
} from "@global-wcag/shared";
import { z } from "zod";
import { can } from "../auth/permissions.js";
import type { ApiConfig } from "../config.js";
import { requirePermission } from "../middleware/auth.js";
import { writeAudit } from "../lib/audit.js";
import { checkDomainRateLimit, clampMaxPages } from "../lib/scan-guards.js";
import {
  SALES_DEFAULT_PRESET,
  SALES_DEFAULT_STANDARD,
  businessNameFromWebsiteUrl,
  salesCrawlSamplePerPattern,
} from "../lib/sales-defaults.js";
import { findOrCreateWebsiteForUrl } from "../lib/website-resolve.js";
import { enqueueScanJob } from "../queue/scan-queue.js";
import { canAccessProspect, prospectListWhere } from "../sales/access.js";

/**
 * Primary sales payload is `{ url }` (+ authorization ack).
 * Advanced fields remain optional for admin/dev/API integrations — not the sales home UI.
 */
const createSalesScanSchema = z
  .object({
    /** Preferred minimal field for sales UI. */
    url: z.string().min(1).optional(),
    /** Alias kept for older clients. */
    websiteUrl: z.string().min(1).optional(),
    businessName: z.string().min(1).max(200).optional(),
    contactName: z.string().max(120).optional().nullable(),
    contactEmail: z.string().email().optional().nullable().or(z.literal("")),
    industry: z.string().max(120).optional().nullable(),
    territory: z.string().max(120).optional().nullable(),
    marketId: z.string().optional().nullable(),
    internalNotes: z.string().max(4000).optional().nullable(),
    preset: z.enum(SCAN_PRESETS as unknown as [ScanPresetId, ...ScanPresetId[]]).optional(),
    accessibilityStandard: z
      .enum(ACCESSIBILITY_STANDARDS as unknown as [AccessibilityStandard, ...AccessibilityStandard[]])
      .optional(),
    /** Report delivery: always to authenticated rep — prospect email never auto-receives. */
    emailReportToRep: z.boolean().default(true),
    authorizedAcknowledgement: z.literal(true),
    customMaxPages: z.number().int().min(1).max(500).optional(),
    customCrawlSite: z.boolean().optional(),
    pricingEstimateCents: z.number().int().min(0).optional().nullable(),
    pricingNote: z.string().max(500).optional().nullable(),
  })
  .superRefine((body, ctx) => {
    if (!(body.url?.trim() || body.websiteUrl?.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "url is required",
        path: ["url"],
      });
    }
  })
  .transform((body) => {
    const websiteUrl = (body.websiteUrl?.trim() || body.url?.trim() || "") as string;
    return {
      ...body,
      websiteUrl,
      businessName: body.businessName?.trim() || undefined,
      preset: body.preset ?? SALES_DEFAULT_PRESET,
      accessibilityStandard: body.accessibilityStandard ?? SALES_DEFAULT_STANDARD,
      emailReportToRep: body.emailReportToRep !== false,
    };
  });

async function userMarketIds(userId: string): Promise<string[]> {
  if (userId === "dev-open-auth") return [];
  const rows = await prisma.userMarket.findMany({ where: { userId }, select: { marketId: true } });
  return rows.map((r) => r.marketId);
}

function presetToScanOptions(
  preset: ScanPresetId,
  standard: AccessibilityStandard,
  custom?: { maxPages?: number; crawlSite?: boolean }
) {
  const meta = SCAN_PRESET_META[preset];
  const maxPages =
    preset === "CUSTOM" && custom?.maxPages != null ? custom.maxPages : meta.maxPages;
  const crawlSite =
    preset === "CUSTOM" && custom?.crawlSite != null ? custom.crawlSite : meta.crawlSite;
  // AAA maps to A+AA+applicable AAA scanner scope; A/AA stay at A+AA.
  const scope =
    standard === "WCAG22_AAA" ? "A+AA+AAA" : standard === "WCAG22_A" ? "A+AA" : "A+AA";
  /** Sales demo (QUICK ≤5): light sitemap + shorter settle. Deeper presets keep full discovery. */
  const salesDemo = preset === "QUICK" && maxPages <= 5;
  const internalDeep = preset === "INTERNAL_DEEP";
  return {
    crawlSite,
    maxPages,
    followInPageLinks: internalDeep,
    crawlSamplePerDuplicatePattern: salesCrawlSamplePerPattern(preset),
    preferHighValuePages: true,
    ...(salesDemo
      ? {
          maxSitemapDocuments: 6,
          settleQuietMs: 350,
          settleMaxMs: 5_000,
        }
      : {}),
    ...(internalDeep
      ? {
          maxSitemapDocuments: 160,
          settleQuietMs: 700,
          settleMaxMs: 12_000,
          axeIncludeBestPractice: true,
          deepAuditPacks: true,
        }
      : {}),
    wcagConformanceScope: scope as "A+AA" | "A+AA+AAA",
    includeWcagPrincipleChecklists: true,
    includeWcag22NewStubs: true,
  };
}

export function salesRoutes(cfg: ApiConfig): Router {
  const router = Router();

  router.get("/presets", requirePermission("sales:prospect", cfg), (_req, res) => {
    res.json({
      presets: SCAN_PRESETS.map((id) => ({ id, ...SCAN_PRESET_META[id] })),
      standards: ACCESSIBILITY_STANDARDS,
      statuses: OPPORTUNITY_STATUSES,
      /** Applied automatically by POST /scans when omitted (sales home sends only url + ack). */
      defaults: {
        preset: SALES_DEFAULT_PRESET,
        accessibilityStandard: SALES_DEFAULT_STANDARD,
        emailReportToRep: true,
      },
      disclaimer:
        "Automated scans assist WCAG evaluation and do not prove legal conformance. Prospect contact emails never receive report deliveries automatically.",
    });
  });

  router.get("/markets", requirePermission("sales:prospect", cfg), async (req, res) => {
    const markets = await prisma.market.findMany({ orderBy: { name: "asc" } });
    res.json({ markets });
  });

  router.post("/markets", requirePermission("admin:system", cfg), async (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : undefined;
    if (!name) {
      res.status(400).json({ error: "name required" });
      return;
    }
    const market = await prisma.market.create({ data: { name, code: code || null } });
    res.status(201).json({ market });
  });

  router.get("/prospects", requirePermission("sales:prospect", cfg), async (req, res) => {
    const marketIds = await userMarketIds(req.user!.id);
    const prospects = await prisma.prospect.findMany({
      where: prospectListWhere(req.user!, marketIds),
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: {
        owner: { select: { id: true, email: true, name: true } },
        market: true,
        opportunities: {
          orderBy: { updatedAt: "desc" },
          take: 3,
          select: { id: true, status: true, scanJobId: true, updatedAt: true },
        },
      },
    });
    res.json({ prospects });
  });

  router.get("/prospects/:id", requirePermission("sales:prospect", cfg), async (req, res) => {
    const marketIds = await userMarketIds(req.user!.id);
    const prospect = await prisma.prospect.findUnique({
      where: { id: req.params.id },
      include: {
        owner: { select: { id: true, email: true, name: true } },
        market: true,
        opportunities: { orderBy: { updatedAt: "desc" } },
        scanJobs: {
          orderBy: { createdAt: "desc" },
          take: 10,
          include: {
            report: {
              select: {
                id: true,
                score: true,
                issueCount: true,
                executivePdfKey: true,
                technicalPdfKey: true,
                emailStatus: true,
                deliveredAt: true,
              },
            },
          },
        },
      },
    });
    if (!prospect || !canAccessProspect(req.user!, prospect, marketIds)) {
      res.status(404).json({ error: "Prospect not found" });
      return;
    }
    res.json({ prospect });
  });

  /**
   * Create prospect + opportunity + queued scan in one authorized sales workflow.
   * Report email goes to the authenticated rep (never prospect contactEmail).
   */
  router.post("/scans", requirePermission("scan:create", cfg), async (req, res) => {
    if (!can(req.user!.role, "sales:prospect") && req.user!.id !== "dev-open-auth") {
      res.status(403).json({ error: "Missing permission: sales:prospect" });
      return;
    }

    const parsed = createSalesScanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid sales scan payload", details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    if (data.preset === "CUSTOM" || data.preset === "INTERNAL_DEEP") {
      const allowDeep =
        can(req.user!.role, "admin:system") ||
        req.user!.role === "DEVELOPMENT_TEAM" ||
        req.user!.id === "dev-open-auth";
      if (!allowDeep) {
        res.status(403).json({
          error:
            data.preset === "INTERNAL_DEEP"
              ? "Internal deep audit requires Development Team or Admin"
              : "Custom preset requires Development Team or Admin",
        });
        return;
      }
    }

    if (data.pricingEstimateCents != null && !can(req.user!.role, "sales:pricing_config") && req.user!.id !== "dev-open-auth") {
      res.status(403).json({ error: "Pricing estimates require sales:pricing_config" });
      return;
    }

    const validated = await validateScanTargetUrl(data.websiteUrl, { followRedirects: true });
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    if (!checkDomainRateLimit(cfg, req, res, validated.url)) {
      return;
    }

    const ownerId = req.user!.id === "dev-open-auth" ? null : req.user!.id;
    const businessName =
      data.businessName || businessNameFromWebsiteUrl(validated.url);
    const resolvedOpts = presetToScanOptions(data.preset, data.accessibilityStandard, {
      maxPages: data.customMaxPages,
      crawlSite: data.customCrawlSite,
    });
    const scanOpts = {
      ...resolvedOpts,
      maxPages: clampMaxPages(cfg, resolvedOpts.maxPages, resolvedOpts.maxPages),
    };

    // Same canonical domain → same Website (monitoring attention row); new prospect/opportunity still created.
    const { website } = await findOrCreateWebsiteForUrl(validated.url, { name: businessName });

    const prospect = await prisma.prospect.create({
      data: {
        businessName,
        websiteUrl: validated.url,
        contactName: data.contactName || null,
        contactEmail: data.contactEmail ? data.contactEmail : null,
        industry: data.industry || null,
        territory: data.territory || req.user!.name || null,
        internalNotes: data.internalNotes || null,
        marketId: data.marketId || null,
        websiteId: website.id,
        ownerId,
      },
    });

    const configJson: Record<string, unknown> = {
      url: validated.url,
      ...scanOpts,
      /** Real issue JPEG evidence for sales results (capped in scanner). */
      captureScreenshots: true,
      maxScreenshotIssues: 48,
      salesPreset: data.preset,
      accessibilityStandard: data.accessibilityStandard,
      emailReportToRep: data.emailReportToRep !== false,
      /** Explicit: never email prospect contact */
      neverEmailProspectContact: true,
      authorizedAcknowledgement: true,
    };

    const job = await prisma.scanJob.create({
      data: {
        status: ScanJobStatus.QUEUED,
        targetUrl: validated.url,
        websiteId: website.id,
        prospectId: prospect.id,
        requestedById: ownerId,
        configJson: configJson as Prisma.InputJsonValue,
        progressMessage: "Queued sales scan",
        progressPhase: "init",
      },
    });

    const opportunity = await prisma.salesOpportunity.create({
      data: {
        prospectId: prospect.id,
        status: OpportunityStatus.SCAN_SCHEDULED,
        ownerId,
        marketId: data.marketId || null,
        scanJobId: job.id,
        pricingEstimateCents: data.pricingEstimateCents ?? null,
        pricingNote:
          data.pricingEstimateCents != null
            ? data.pricingNote || "Estimate only — not a quote or contract."
            : null,
      },
    });

    try {
      const bullJobId = await enqueueScanJob(cfg, job.id);
      await prisma.scanJob.update({ where: { id: job.id }, data: { bullJobId } });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await prisma.scanJob.update({
        where: { id: job.id },
        data: { status: ScanJobStatus.FAILED, errorMessage: message, completedAt: new Date() },
      });
      res.status(503).json({ error: "Queue unavailable", detail: message, jobId: job.id });
      return;
    }

    await writeAudit({
      action: "sales.scan_create",
      req,
      targetType: "scanJob",
      targetId: job.id,
      meta: { prospectId: prospect.id, opportunityId: opportunity.id },
    });

    res.status(202).json({
      prospectId: prospect.id,
      opportunityId: opportunity.id,
      jobId: job.id,
      targetUrl: validated.url,
      reportRecipientPolicy:
        "Reports email the authenticated sales rep only. Prospect contactEmail is never used for report delivery.",
      disclaimer:
        "Scan assists WCAG evaluation; it is not a legal conformance certificate.",
      eventsUrl: `/api/v1/scans/${job.id}/events`,
      statusUrl: `/api/v1/scans/${job.id}`,
    });
  });

  router.get("/opportunities/:id", requirePermission("sales:opportunity", cfg), async (req, res) => {
    const marketIds = await userMarketIds(req.user!.id);
    const opportunity = await prisma.salesOpportunity.findUnique({
      where: { id: req.params.id },
      include: {
        prospect: true,
        scanJob: {
          include: {
            report: {
              select: {
                score: true,
                issueCount: true,
                emailStatus: true,
                executivePdfKey: true,
                technicalPdfKey: true,
                deliveredAt: true,
              },
            },
          },
        },
      },
    });
    if (!opportunity || !canAccessProspect(req.user!, opportunity.prospect, marketIds)) {
      res.status(404).json({ error: "Opportunity not found" });
      return;
    }

    /** Prior jobs for this prospect (never deleted by rescan). Latest is also `opportunity.scanJobId`. */
    const scanHistory = await prisma.scanJob.findMany({
      where: { prospectId: opportunity.prospectId },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        status: true,
        createdAt: true,
        completedAt: true,
        progressMessage: true,
        report: {
          select: {
            score: true,
            issueCount: true,
            executivePdfKey: true,
            technicalPdfKey: true,
          },
        },
      },
    });

    res.json({ opportunity, scanHistory });
  });

  /**
   * Queue a new ScanJob for the same prospect/website. Keeps all prior jobs, reports, and PDFs.
   * Updates opportunity.scanJobId to the new job (latest results); history via prospect.scanJobs.
   */
  router.post(
    "/opportunities/:id/rescan",
    requirePermission("scan:create", cfg),
    async (req, res) => {
      if (!can(req.user!.role, "sales:prospect") && req.user!.id !== "dev-open-auth") {
        res.status(403).json({ error: "Missing permission: sales:prospect" });
        return;
      }

      const ack = req.body?.authorizedAcknowledgement;
      if (ack !== true) {
        res.status(400).json({ error: "authorizedAcknowledgement must be true" });
        return;
      }

      const marketIds = await userMarketIds(req.user!.id);
      const opportunity = await prisma.salesOpportunity.findUnique({
        where: { id: req.params.id },
        include: {
          prospect: true,
          scanJob: { select: { id: true, status: true, configJson: true } },
        },
      });
      if (!opportunity || !canAccessProspect(req.user!, opportunity.prospect, marketIds)) {
        res.status(404).json({ error: "Opportunity not found" });
        return;
      }

      const inFlight = await prisma.scanJob.findFirst({
        where: {
          prospectId: opportunity.prospectId,
          status: { in: [ScanJobStatus.QUEUED, ScanJobStatus.ACTIVE] },
        },
        select: { id: true, status: true },
      });
      if (inFlight) {
        res.status(409).json({
          error: "A scan is already in progress for this prospect",
          jobId: inFlight.id,
          status: inFlight.status,
        });
        return;
      }

      const websiteUrl = opportunity.prospect.websiteUrl;
      const validated = await validateScanTargetUrl(websiteUrl, { followRedirects: true });
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      if (!checkDomainRateLimit(cfg, req, res, validated.url)) {
        return;
      }

      const ownerId = req.user!.id === "dev-open-auth" ? null : req.user!.id;
      const priorConfig =
        opportunity.scanJob?.configJson && typeof opportunity.scanJob.configJson === "object"
          ? (opportunity.scanJob.configJson as Record<string, unknown>)
          : {};

      const resolvedOpts = presetToScanOptions(SALES_DEFAULT_PRESET, SALES_DEFAULT_STANDARD);
      const scanOpts = {
        ...resolvedOpts,
        maxPages: clampMaxPages(cfg, resolvedOpts.maxPages, resolvedOpts.maxPages),
      };

      const configJson: Record<string, unknown> = {
        ...priorConfig,
        url: validated.url,
        ...scanOpts,
        captureScreenshots: true,
        maxScreenshotIssues: 48,
        salesPreset: SALES_DEFAULT_PRESET,
        accessibilityStandard: SALES_DEFAULT_STANDARD,
        emailReportToRep: priorConfig.emailReportToRep !== false,
        neverEmailProspectContact: true,
        authorizedAcknowledgement: true,
        rescanOfJobId: opportunity.scanJobId ?? null,
      };

      const previousJobId = opportunity.scanJobId;

      const job = await prisma.scanJob.create({
        data: {
          status: ScanJobStatus.QUEUED,
          targetUrl: validated.url,
          websiteId: opportunity.prospect.websiteId,
          prospectId: opportunity.prospectId,
          requestedById: ownerId,
          configJson: configJson as Prisma.InputJsonValue,
          progressMessage: "Queued rescan",
          progressPhase: "init",
        },
      });

      await prisma.salesOpportunity.update({
        where: { id: opportunity.id },
        data: {
          scanJobId: job.id,
          status: OpportunityStatus.SCAN_SCHEDULED,
          recommendedServices: Prisma.DbNull,
        },
      });

      try {
        const bullJobId = await enqueueScanJob(cfg, job.id);
        await prisma.scanJob.update({ where: { id: job.id }, data: { bullJobId } });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        await prisma.scanJob.update({
          where: { id: job.id },
          data: {
            status: ScanJobStatus.FAILED,
            errorMessage: message,
            completedAt: new Date(),
          },
        });
        if (previousJobId) {
          await prisma.salesOpportunity.update({
            where: { id: opportunity.id },
            data: { scanJobId: previousJobId },
          });
        }
        res.status(503).json({ error: "Queue unavailable", detail: message, jobId: job.id });
        return;
      }

      await writeAudit({
        action: "sales.scan_rescan",
        req,
        targetType: "scanJob",
        targetId: job.id,
        meta: {
          opportunityId: opportunity.id,
          prospectId: opportunity.prospectId,
          previousJobId,
        },
      });

      res.status(202).json({
        opportunityId: opportunity.id,
        prospectId: opportunity.prospectId,
        jobId: job.id,
        previousJobId,
        targetUrl: validated.url,
        note: "Prior scan jobs and PDFs are retained. Opportunity now points at this new job.",
        eventsUrl: `/api/v1/scans/${job.id}/events`,
        statusUrl: `/api/v1/scans/${job.id}`,
      });
    }
  );

  /**
   * Sales-grade report brief from the same ReportArtifact.reportJson as the main scanner.
   * ACL: sales:opportunity + canAccessProspect (owner / market team / admin).
   * Screenshots are real issue JPEGs when the job ran with captureScreenshots.
   */
  router.get("/opportunities/:id/report", requirePermission("sales:opportunity", cfg), async (req, res) => {
    const marketIds = await userMarketIds(req.user!.id);
    const opportunity = await prisma.salesOpportunity.findUnique({
      where: { id: req.params.id },
      include: {
        prospect: true,
        scanJob: {
          include: {
            report: true,
          },
        },
      },
    });
    if (!opportunity || !canAccessProspect(req.user!, opportunity.prospect, marketIds)) {
      res.status(404).json({ error: "Opportunity not found" });
      return;
    }
    if (!can(req.user!.role, "report:read") && req.user!.id !== "dev-open-auth") {
      res.status(403).json({ error: "Missing permission: report:read" });
      return;
    }
    const artifact = opportunity.scanJob?.report;
    if (!artifact?.reportJson) {
      res.status(404).json({ error: "Report not ready" });
      return;
    }

    const report = artifact.reportJson as unknown as ScanReport;
    // Prefer recomputed findings health when artifact was stored under older SCORE_VERSION.
    const useStored =
      typeof artifact.score === "number" &&
      typeof artifact.scoreVersion === "number" &&
      artifact.scoreVersion >= SCORE_VERSION;
    const brief = buildSalesScanBrief(report, {
      storedScore: useStored ? artifact.score : undefined,
      maxScreenshots: 24,
      maxBarriers: 8,
    });

    await writeAudit({
      action: "sales.report_read",
      req,
      targetType: "salesOpportunity",
      targetId: opportunity.id,
      meta: {
        jobId: opportunity.scanJobId,
        screenshotCount: brief.screenshots.length,
      },
    });

    res.json({
      opportunityId: opportunity.id,
      jobId: opportunity.scanJobId,
      prospect: {
        id: opportunity.prospect.id,
        businessName: opportunity.prospect.businessName,
        websiteUrl: opportunity.prospect.websiteUrl,
      },
      downloads: {
        executivePdf: artifact.executivePdfKey
          ? `/api/v1/scans/${opportunity.scanJobId}/reports/executive.pdf`
          : null,
        technicalPdf: artifact.technicalPdfKey
          ? `/api/v1/scans/${opportunity.scanJobId}/reports/technical.pdf`
          : null,
        fullJson:
          opportunity.scanJobId && can(req.user!.role, "report:read")
            ? `/api/v1/scans/${opportunity.scanJobId}/report`
            : null,
      },
      brief,
      recommendedServices: opportunity.recommendedServices ?? brief.recommendations,
    });
  });

  router.get("/opportunities", requirePermission("sales:opportunity", cfg), async (req, res) => {
    const marketIds = await userMarketIds(req.user!.id);
    const where: Prisma.SalesOpportunityWhereInput =
      req.user!.id === "dev-open-auth" || can(req.user!.role, "sales:prospect_team")
        ? marketIds.length && req.user!.role === "SALES_MANAGER"
          ? { OR: [{ ownerId: req.user!.id }, { marketId: { in: marketIds } }] }
          : can(req.user!.role, "admin:system") || can(req.user!.role, "scan:read_all")
            ? {}
            : marketIds.length
              ? { OR: [{ ownerId: req.user!.id }, { marketId: { in: marketIds } }] }
              : { ownerId: req.user!.id }
        : { ownerId: req.user!.id };

    const opportunities = await prisma.salesOpportunity.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: {
        prospect: { select: { id: true, businessName: true, websiteUrl: true } },
        scanJob: {
          select: {
            id: true,
            status: true,
            progressMessage: true,
            report: { select: { score: true, issueCount: true, emailStatus: true, deliveredAt: true } },
          },
        },
      },
    });
    res.json({ opportunities });
  });

  router.patch("/opportunities/:id", requirePermission("sales:opportunity", cfg), async (req, res) => {
    const marketIds = await userMarketIds(req.user!.id);
    const opp = await prisma.salesOpportunity.findUnique({
      where: { id: req.params.id },
      include: { prospect: true },
    });
    if (!opp || !canAccessProspect(req.user!, opp.prospect, marketIds)) {
      res.status(404).json({ error: "Opportunity not found" });
      return;
    }

    const statusRaw = req.body?.status;
    const notes = typeof req.body?.notes === "string" ? req.body.notes : undefined;
    let status: OpportunityStatus | undefined;
    if (typeof statusRaw === "string" && (OPPORTUNITY_STATUSES as readonly string[]).includes(statusRaw)) {
      status = statusRaw as OpportunityStatus;
    }

    let pricingEstimateCents: number | null | undefined = undefined;
    let pricingNote: string | null | undefined = undefined;
    if (req.body?.pricingEstimateCents !== undefined) {
      if (!can(req.user!.role, "sales:pricing_config") && req.user!.id !== "dev-open-auth") {
        res.status(403).json({ error: "Missing permission: sales:pricing_config" });
        return;
      }
      pricingEstimateCents =
        req.body.pricingEstimateCents === null ? null : Number(req.body.pricingEstimateCents);
      pricingNote =
        typeof req.body.pricingNote === "string"
          ? req.body.pricingNote
          : "Estimate only — not a quote or contract.";
    }

    // Refresh recommendations from linked report if requested
    let recommendedServices: Prisma.InputJsonValue | undefined;
    if (req.body?.refreshRecommendations === true && opp.scanJobId) {
      const artifact = await prisma.reportArtifact.findUnique({ where: { scanJobId: opp.scanJobId } });
      if (artifact?.reportJson) {
        recommendedServices = recommendationsFromReport(
          artifact.reportJson as unknown as ScanReport
        ) as unknown as Prisma.InputJsonValue;
      }
    }

    const updated = await prisma.salesOpportunity.update({
      where: { id: opp.id },
      data: {
        ...(status ? { status } : {}),
        ...(notes !== undefined ? { notes } : {}),
        ...(pricingEstimateCents !== undefined ? { pricingEstimateCents, pricingNote } : {}),
        ...(recommendedServices !== undefined ? { recommendedServices } : {}),
      },
      include: { prospect: true, scanJob: { include: { report: true } } },
    });
    res.json({ opportunity: updated });
  });

  router.post(
    "/opportunities/:id/sync-from-scan",
    requirePermission("sales:opportunity", cfg),
    async (req, res) => {
      const marketIds = await userMarketIds(req.user!.id);
      const opp = await prisma.salesOpportunity.findUnique({
        where: { id: req.params.id },
        include: { prospect: true, scanJob: { include: { report: true } } },
      });
      if (!opp || !canAccessProspect(req.user!, opp.prospect, marketIds)) {
        res.status(404).json({ error: "Opportunity not found" });
        return;
      }
      if (!opp.scanJob?.report?.reportJson) {
        res.status(400).json({ error: "No completed report on linked scan" });
        return;
      }
      const report = opp.scanJob.report.reportJson as unknown as ScanReport;
      const recommendedServices = recommendationsFromReport(report);
      const emailDone = opp.scanJob.report.emailStatus === "sent" || opp.scanJob.report.deliveredAt;
      const updated = await prisma.salesOpportunity.update({
        where: { id: opp.id },
        data: {
          status: emailDone ? OpportunityStatus.REPORT_SENT : OpportunityStatus.SCAN_COMPLETE,
          recommendedServices: recommendedServices as unknown as Prisma.InputJsonValue,
        },
      });
      res.json({
        opportunity: updated,
        recommendations: recommendedServices,
        disclaimer:
          "Recommendations are scoping hints from automated findings — not legal risk scores.",
      });
    }
  );

  return router;
}

export type { OppStatus };
