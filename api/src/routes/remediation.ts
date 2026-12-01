import { Router } from "express";
import {
  FindingWorkflowStatus,
  prisma,
  ScanJobStatus,
} from "@global-wcag/database";
import {
  FINDING_STATUS_LABELS,
  FINDING_WORKFLOW_STATUSES,
  STATUSES_REQUIRING_REASON,
  type FindingWorkflowStatusId,
} from "@global-wcag/shared";
import { z } from "zod";
import type { ApiConfig } from "../config.js";
import { writeAudit } from "../lib/audit.js";
import { assertSafeTargetUrl, checkDomainRateLimit, clampMaxPages } from "../lib/scan-guards.js";
import { requirePermission } from "../middleware/auth.js";
import { enqueueScanJob } from "../queue/scan-queue.js";

const statusSchema = z.enum([
  "OPEN",
  "IN_REVIEW",
  "ASSIGNED",
  "REMEDIATION_IN_PROGRESS",
  "PENDING_VERIFICATION",
  "RESOLVED",
  "ACCEPTED_EXCEPTION",
  "FALSE_POSITIVE",
]);

const patchSchema = z.object({
  status: statusSchema.optional(),
  assignedToId: z.string().nullable().optional(),
  dueAt: z.string().datetime().nullable().optional(),
  documentedReason: z.string().max(4000).optional(),
  remediationNotes: z.string().max(8000).nullable().optional(),
  evidenceRefs: z.unknown().optional(),
});

export function remediationRoutes(cfg: ApiConfig): Router {
  const router = Router();

  router.get("/meta", requirePermission("remediation:read", cfg), (_req, res) => {
    res.json({
      statuses: FINDING_WORKFLOW_STATUSES.map((s) => ({
        id: s,
        label: FINDING_STATUS_LABELS[s],
        requiresReason: STATUSES_REQUIRING_REASON.includes(s),
      })),
      disclaimer:
        "Remediation tracking is an internal workflow. OpenA11y never modifies client websites automatically.",
    });
  });

  router.get("/findings", requirePermission("remediation:read", cfg), async (req, res) => {
    const websiteId = typeof req.query.websiteId === "string" ? req.query.websiteId : undefined;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const assignedToMe = req.query.assignedToMe === "1";
    const page = Math.max(1, Number(req.query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 25)));

    const where = {
      ...(websiteId ? { websiteId } : {}),
      ...(status && FINDING_WORKFLOW_STATUSES.includes(status as FindingWorkflowStatusId)
        ? { status: status as FindingWorkflowStatus }
        : {}),
      ...(assignedToMe && req.user && req.user.id !== "dev-open-auth"
        ? { assignedToId: req.user.id }
        : {}),
    };

    const [total, findings] = await Promise.all([
      prisma.accessibilityFinding.count({ where }),
      prisma.accessibilityFinding.findMany({
        where,
        orderBy: [{ status: "asc" }, { dueAt: "asc" }, { updatedAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          website: { select: { id: true, domainName: true, name: true, baseUrl: true } },
          assignedTo: { select: { id: true, email: true, name: true } },
          _count: { select: { comments: true, history: true } },
        },
      }),
    ]);

    res.json({ total, page, pageSize, findings });
  });

  router.get("/findings/:id", requirePermission("remediation:read", cfg), async (req, res) => {
    const finding = await prisma.accessibilityFinding.findUnique({
      where: { id: req.params.id },
      include: {
        website: { select: { id: true, domainName: true, name: true, baseUrl: true } },
        assignedTo: { select: { id: true, email: true, name: true } },
        history: { orderBy: { createdAt: "desc" }, include: { actor: { select: { id: true, email: true, name: true } } } },
        comments: { orderBy: { createdAt: "desc" }, include: { author: { select: { id: true, email: true, name: true } } } },
        occurrences: {
          orderBy: { createdAt: "desc" },
          take: 20,
          include: { scanJob: { select: { id: true, completedAt: true, status: true } } },
        },
      },
    });
    if (!finding) {
      res.status(404).json({ error: "Finding not found" });
      return;
    }
    res.json({ finding });
  });

  router.patch("/findings/:id", requirePermission("remediation:manage", cfg), async (req, res) => {
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid patch", details: parsed.error.flatten() });
      return;
    }
    const existing = await prisma.accessibilityFinding.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: "Finding not found" });
      return;
    }
    const d = parsed.data;
    if (d.status && STATUSES_REQUIRING_REASON.includes(d.status as FindingWorkflowStatusId)) {
      const reason = (d.documentedReason ?? existing.documentedReason ?? "").trim();
      if (reason.length < 8) {
        res.status(400).json({
          error: "Documented reason required (min 8 chars) for exceptions and false positives",
        });
        return;
      }
    }

    const actorId = req.user?.id === "dev-open-auth" ? null : req.user?.id ?? null;
    const nextStatus = d.status ? (d.status as FindingWorkflowStatus) : undefined;

    const finding = await prisma.$transaction(async (tx) => {
      const updated = await tx.accessibilityFinding.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          assignedToId:
            d.assignedToId === undefined
              ? undefined
              : d.assignedToId,
          dueAt: d.dueAt === undefined ? undefined : d.dueAt ? new Date(d.dueAt) : null,
          documentedReason: d.documentedReason,
          remediationNotes: d.remediationNotes === null ? null : d.remediationNotes,
          evidenceRefs: d.evidenceRefs === undefined ? undefined : (d.evidenceRefs as object),
          resolvedAt:
            nextStatus === undefined
              ? undefined
              : nextStatus === FindingWorkflowStatus.RESOLVED
                ? new Date()
                : null,
        },
      });
      if (nextStatus && nextStatus !== existing.status) {
        await tx.findingStatusHistory.create({
          data: {
            findingId: existing.id,
            fromStatus: existing.status,
            toStatus: nextStatus,
            reason: d.documentedReason ?? d.remediationNotes ?? null,
            actorId,
          },
        });
      }
      return updated;
    });

    // Refresh denormalized open count
    const openCount = await prisma.accessibilityFinding.count({
      where: {
        websiteId: existing.websiteId,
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
    });
    await prisma.website.update({
      where: { id: existing.websiteId },
      data: { openFindingCount: openCount },
    });

    await writeAudit({
      action: "remediation.update",
      req,
      targetType: "finding",
      targetId: finding.id,
      meta: { status: finding.status },
    });
    res.json({ finding });
  });

  router.post(
    "/findings/:id/comments",
    requirePermission("remediation:manage", cfg),
    async (req, res) => {
      const body = z.object({ body: z.string().min(1).max(8000) }).safeParse(req.body);
      if (!body.success) {
        res.status(400).json({ error: "Comment body required" });
        return;
      }
      const existing = await prisma.accessibilityFinding.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        res.status(404).json({ error: "Finding not found" });
        return;
      }
      const comment = await prisma.findingComment.create({
        data: {
          findingId: existing.id,
          body: body.data.body,
          authorId: req.user?.id === "dev-open-auth" ? null : req.user?.id ?? null,
        },
      });
      res.status(201).json({ comment });
    }
  );

  /** Queue a verification scan for the finding's website (read-only crawl — never mutates the site). */
  router.post(
    "/findings/:id/verify-scan",
    requirePermission("remediation:manage", cfg),
    async (req, res) => {
      const finding = await prisma.accessibilityFinding.findUnique({
        where: { id: req.params.id },
        include: { website: { include: { monitoringConfig: true } } },
      });
      if (!finding) {
        res.status(404).json({ error: "Finding not found" });
        return;
      }

      await prisma.accessibilityFinding.update({
        where: { id: finding.id },
        data: { status: FindingWorkflowStatus.PENDING_VERIFICATION },
      });
      await prisma.findingStatusHistory.create({
        data: {
          findingId: finding.id,
          fromStatus: finding.status,
          toStatus: FindingWorkflowStatus.PENDING_VERIFICATION,
          reason: "Verification scan requested",
          actorId: req.user?.id === "dev-open-auth" ? null : req.user?.id ?? null,
        },
      });

      const validated = await assertSafeTargetUrl(finding.website.baseUrl);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      if (!checkDomainRateLimit(cfg, req, res, validated.url)) {
        return;
      }
      const maxPages = clampMaxPages(cfg, finding.website.monitoringConfig?.maxPages ?? 15);
      const job = await prisma.scanJob.create({
        data: {
          status: ScanJobStatus.QUEUED,
          targetUrl: validated.url,
          websiteId: finding.websiteId,
          requestedById: req.user?.id === "dev-open-auth" ? null : req.user?.id ?? null,
          configJson: {
            url: validated.url,
            crawlSite: true,
            maxPages,
            source: "verification-scan",
            verificationFindingId: finding.id,
            emailReportToRep: false,
          },
          progressMessage: "Queued verification scan",
          progressPhase: "init",
        },
      });

      try {
        const bullJobId = await enqueueScanJob(cfg, job.id);
        await prisma.scanJob.update({ where: { id: job.id }, data: { bullJobId } });
        await prisma.accessibilityFinding.update({
          where: { id: finding.id },
          data: { verificationScanJobId: job.id },
        });
        await writeAudit({
          action: "remediation.verify_scan",
          req,
          targetType: "finding",
          targetId: finding.id,
          meta: { jobId: job.id },
        });
        res.status(202).json({
          jobId: job.id,
          findingId: finding.id,
          note: "Verification is read-only. Platform never modifies client websites.",
        });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        res.status(503).json({ error: "Queue unavailable", detail: message, jobId: job.id });
      }
    }
  );

  return router;
}
