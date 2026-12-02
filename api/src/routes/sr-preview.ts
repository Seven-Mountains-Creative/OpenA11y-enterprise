import { Router } from "express";
import { prisma } from "@global-wcag/database";
import {
  captureSrPreview,
  srPreviewFromStoredEvidence,
  validateScanTargetUrl,
  type SrPreviewResult,
} from "@global-wcag/scanner";
import type { ScanReport } from "@global-wcag/shared";
import { z } from "zod";
import { can } from "../auth/permissions.js";
import type { ApiConfig } from "../config.js";
import { writeAudit } from "../lib/audit.js";
import { checkDomainRateLimit } from "../lib/scan-guards.js";
import { requirePermission } from "../middleware/auth.js";

const generateSchema = z.object({
  url: z.string().min(1),
  /** When set, try stored scan evidence first; live capture only if missing or forceLive. */
  scanJobId: z.string().optional(),
  forceLive: z.boolean().optional(),
});

export function canReadScanJobForSrPreview(
  user: Express.Request["user"],
  job: { requestedById: string | null; prospect?: { ownerId: string | null } | null }
): boolean {
  if (!user) return false;
  if (user.id === "dev-open-auth") return true;
  if (can(user.role, "scan:read_all")) return true;
  if (job.requestedById === user.id && can(user.role, "scan:read")) return true;
  if (
    job.prospect?.ownerId === user.id &&
    can(user.role, "sales:opportunity") &&
    can(user.role, "report:read")
  ) {
    return true;
  }
  return false;
}

export async function loadStoredSrPreview(
  scanJobId: string,
  user: Express.Request["user"]
): Promise<{ preview: SrPreviewResult | null; error?: string; status?: number }> {
  const job = await prisma.scanJob.findUnique({
    where: { id: scanJobId },
    include: {
      report: true,
      prospect: { select: { ownerId: true } },
    },
  });
  if (!job || !canReadScanJobForSrPreview(user, job)) {
    return { preview: null, error: "Scan job not found", status: 404 };
  }
  if (!job.report?.reportJson) {
    return { preview: null, error: "Scan report not ready", status: 404 };
  }
  const report = job.report.reportJson as unknown as ScanReport;
  const preview = srPreviewFromStoredEvidence(report.accessibilityTreePreview, {
    url: report.targetUrl || job.targetUrl,
  });
  if (!preview) {
    return {
      preview: null,
      error:
        "No accessibility tree evidence on this scan. Use Generate preview for a live Playwright snapshot, or re-run a scan that captures page evidence.",
      status: 404,
    };
  }
  return { preview };
}

/**
 * POST /api/v1/sr-preview — light Playwright a11y-tree snapshot for one URL.
 * Optionally reuses stored evidence from scanJobId unless forceLive.
 */
export function srPreviewRoutes(cfg: ApiConfig): Router {
  const router = Router();

  router.post("/", requirePermission("scan:create", cfg), async (req, res) => {
    const parsed = generateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid payload", details: parsed.error.flatten() });
      return;
    }

    const { url, scanJobId, forceLive } = parsed.data;

    if (scanJobId && !forceLive) {
      const loaded = await loadStoredSrPreview(scanJobId, req.user);
      if (loaded.preview) {
        res.json(loaded.preview);
        return;
      }
    }

    const validated = await validateScanTargetUrl(url, { followRedirects: true });
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    if (!checkDomainRateLimit(cfg, req, res, validated.url)) {
      return;
    }

    try {
      const preview = await captureSrPreview({
        url: validated.url,
        navigationTimeoutMs: 45_000,
      });
      await writeAudit({
        action: "scan.create",
        req,
        targetType: "srPreview",
        targetId: validated.url.slice(0, 200),
        meta: {
          kind: "sr-preview-live",
          host: new URL(validated.url).hostname,
          nodes: preview.nodeCount,
        },
      });
      res.json(preview);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      res.status(502).json({ error: `SR preview capture failed: ${message.slice(0, 400)}` });
    }
  });

  return router;
}
