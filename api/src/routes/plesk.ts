import { Router } from "express";
import {
  prisma,
  PleskAuthMethod,
  PleskConnectionStatus,
  PleskSyncStatus,
  ScanFrequency,
  ScanJobStatus,
  type Prisma,
} from "@global-wcag/database";
import {
  createPleskClient,
  encryptSecret,
  requireEncryptionKey,
  type PleskCredentials,
} from "@global-wcag/plesk";
import { z } from "zod";
import type { ApiConfig } from "../config.js";
import { writeAudit } from "../lib/audit.js";
import { assertSafeTargetUrl, clampMaxPages, tryConsumeDomainBudget } from "../lib/scan-guards.js";
import { requirePermission } from "../middleware/auth.js";
import { enqueuePleskSync } from "../queue/plesk-queue.js";
import { enqueueScanJob } from "../queue/scan-queue.js";

const credentialsSchema = z.object({
  apiKey: z.string().min(1).optional(),
  username: z.string().min(1).optional(),
  password: z.string().optional(),
});

const serverBodySchema = z.object({
  displayName: z.string().min(1).max(200),
  hostname: z.string().min(1).max(255),
  apiEndpoint: z.string().url(),
  authMethod: z.enum(["API_KEY", "BASIC"]).default("API_KEY"),
  credentials: credentialsSchema.optional(),
  useMock: z.boolean().optional(),
  tlsVerify: z.boolean().optional(),
  syncSchedule: z.string().max(100).nullable().optional(),
  tags: z.array(z.string().max(64)).max(40).optional(),
  includeDomains: z.array(z.string().max(255)).max(500).optional(),
  excludeDomains: z.array(z.string().max(255)).max(500).optional(),
  defaultMonitoring: z
    .object({
      monitoringEnabled: z.boolean().optional(),
      scanFrequency: z
      .enum(["MANUAL", "DAILY", "WEEKLY", "BIWEEKLY", "MONTHLY", "QUARTERLY", "CUSTOM"])
      .optional(),
    })
    .optional(),
});

function publicServer(row: {
  id: string;
  displayName: string;
  hostname: string;
  apiEndpoint: string;
  authMethod: PleskAuthMethod;
  credentialsEnc: string | null;
  useMock: boolean;
  tlsVerify: boolean;
  connectionStatus: PleskConnectionStatus;
  lastHealthAt: Date | null;
  lastHealthMessage: string | null;
  apiVersionHint: string | null;
  syncSchedule: string | null;
  tags: string[];
  includeDomains: string[];
  excludeDomains: string[];
  defaultMonitoring: unknown;
  lastSyncAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    displayName: row.displayName,
    hostname: row.hostname,
    apiEndpoint: row.apiEndpoint,
    authMethod: row.authMethod,
    hasCredentials: Boolean(row.credentialsEnc),
    useMock: row.useMock,
    tlsVerify: row.tlsVerify,
    connectionStatus: row.connectionStatus,
    lastHealthAt: row.lastHealthAt,
    lastHealthMessage: row.lastHealthMessage,
    apiVersionHint: row.apiVersionHint,
    syncSchedule: row.syncSchedule,
    tags: row.tags,
    includeDomains: row.includeDomains,
    excludeDomains: row.excludeDomains,
    defaultMonitoring: row.defaultMonitoring,
    lastSyncAt: row.lastSyncAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    /** Explicit UI flag — mock is never "connected production". */
    connectionLabel: row.useMock
      ? "MOCK (dev/test — not a live Plesk connection)"
      : row.connectionStatus,
  };
}

function encryptCreds(creds: PleskCredentials | undefined): string | null {
  if (!creds) return null;
  if (!creds.apiKey && !creds.username) return null;
  return encryptSecret(JSON.stringify(creds), requireEncryptionKey());
}

export function pleskRoutes(cfg: ApiConfig): Router {
  const router = Router();

  // —— Server admin (Super Admin) ——
  router.get("/servers", requirePermission("plesk:server:manage", cfg), async (_req, res) => {
    const rows = await prisma.pleskServer.findMany({ orderBy: { displayName: "asc" } });
    res.json({ servers: rows.map(publicServer) });
  });

  router.post("/servers", requirePermission("plesk:server:manage", cfg), async (req, res) => {
    const parsed = serverBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid server payload", details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    if (!d.useMock && !d.credentials) {
      res.status(400).json({ error: "Credentials required unless useMock is true" });
      return;
    }
    const row = await prisma.pleskServer.create({
      data: {
        displayName: d.displayName,
        hostname: d.hostname,
        apiEndpoint: d.apiEndpoint,
        authMethod: d.authMethod === "BASIC" ? PleskAuthMethod.BASIC : PleskAuthMethod.API_KEY,
        credentialsEnc: encryptCreds(d.credentials),
        useMock: Boolean(d.useMock),
        tlsVerify: d.tlsVerify !== false,
        connectionStatus: d.useMock ? PleskConnectionStatus.MOCK : PleskConnectionStatus.UNKNOWN,
        syncSchedule: d.syncSchedule ?? null,
        tags: d.tags ?? [],
        includeDomains: d.includeDomains ?? [],
        excludeDomains: d.excludeDomains ?? [],
        defaultMonitoring: d.defaultMonitoring ?? undefined,
      },
    });
    await writeAudit({
      action: "plesk.server_upsert",
      req,
      targetType: "pleskServer",
      targetId: row.id,
      meta: { useMock: row.useMock, hostname: row.hostname },
    });
    res.status(201).json({ server: publicServer(row) });
  });

  router.patch("/servers/:id", requirePermission("plesk:server:manage", cfg), async (req, res) => {
    const parsed = serverBodySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid server payload", details: parsed.error.flatten() });
      return;
    }
    const existing = await prisma.pleskServer.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: "Server not found" });
      return;
    }
    const d = parsed.data;
    const row = await prisma.pleskServer.update({
      where: { id: existing.id },
      data: {
        displayName: d.displayName,
        hostname: d.hostname,
        apiEndpoint: d.apiEndpoint,
        authMethod:
          d.authMethod === undefined
            ? undefined
            : d.authMethod === "BASIC"
              ? PleskAuthMethod.BASIC
              : PleskAuthMethod.API_KEY,
        credentialsEnc:
          d.credentials !== undefined ? encryptCreds(d.credentials) ?? existing.credentialsEnc : undefined,
        useMock: d.useMock,
        tlsVerify: d.tlsVerify,
        connectionStatus:
          d.useMock === true
            ? PleskConnectionStatus.MOCK
            : d.useMock === false
              ? PleskConnectionStatus.UNKNOWN
              : undefined,
        syncSchedule: d.syncSchedule === null ? null : d.syncSchedule,
        tags: d.tags,
        includeDomains: d.includeDomains,
        excludeDomains: d.excludeDomains,
        defaultMonitoring: d.defaultMonitoring,
      },
    });
    res.json({ server: publicServer(row) });
  });

  router.post("/servers/:id/test", requirePermission("plesk:server:manage", cfg), async (req, res) => {
    const server = await prisma.pleskServer.findUnique({ where: { id: req.params.id } });
    if (!server) {
      res.status(404).json({ error: "Server not found" });
      return;
    }
    let credentials: PleskCredentials = {};
    if (server.credentialsEnc) {
      const { decryptSecret } = await import("@global-wcag/plesk");
      credentials = JSON.parse(decryptSecret(server.credentialsEnc, requireEncryptionKey())) as PleskCredentials;
    }
    const client = createPleskClient({
      apiBaseUrl: server.apiEndpoint,
      authMethod: server.authMethod === "BASIC" ? "BASIC" : "API_KEY",
      credentials,
      tlsVerify: server.tlsVerify,
      useMock: server.useMock,
      includeDomains: server.includeDomains,
      excludeDomains: server.excludeDomains,
    });
    const health = await client.health();
    const connectionStatus = server.useMock
      ? PleskConnectionStatus.MOCK
      : health.ok
        ? PleskConnectionStatus.HEALTHY
        : PleskConnectionStatus.UNREACHABLE;
    const updated = await prisma.pleskServer.update({
      where: { id: server.id },
      data: {
        connectionStatus,
        lastHealthAt: new Date(),
        lastHealthMessage: health.message,
        apiVersionHint: health.apiVersionHint ?? null,
      },
    });
    res.json({ health, server: publicServer(updated) });
  });

  router.post("/servers/:id/sync", requirePermission("plesk:server:manage", cfg), async (req, res) => {
    const server = await prisma.pleskServer.findUnique({ where: { id: req.params.id } });
    if (!server) {
      res.status(404).json({ error: "Server not found" });
      return;
    }
    const syncRun = await prisma.pleskSyncRun.create({
      data: {
        pleskServerId: server.id,
        status: PleskSyncStatus.QUEUED,
      },
    });
    try {
      const bullJobId = await enqueuePleskSync(cfg, {
        pleskServerId: server.id,
        syncRunId: syncRun.id,
      });
      await prisma.pleskSyncRun.update({
        where: { id: syncRun.id },
        data: { bullJobId },
      });
      await writeAudit({
        action: "plesk.sync",
        req,
        targetType: "pleskServer",
        targetId: server.id,
        meta: { syncRunId: syncRun.id },
      });
      res.status(202).json({ syncRunId: syncRun.id, status: PleskSyncStatus.QUEUED, bullJobId });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await prisma.pleskSyncRun.update({
        where: { id: syncRun.id },
        data: { status: PleskSyncStatus.FAILED, errorMessage: message, finishedAt: new Date() },
      });
      res.status(503).json({ error: "Queue unavailable", detail: message, syncRunId: syncRun.id });
    }
  });

  router.get("/servers/:id/sync-runs", requirePermission("plesk:server:manage", cfg), async (req, res) => {
    const runs = await prisma.pleskSyncRun.findMany({
      where: { pleskServerId: req.params.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    res.json({ runs });
  });

  // —— Inventory (Dev Team + Read-Only read) ——
  router.get("/inventory", requirePermission("plesk:inventory:read", cfg), async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const serverId = typeof req.query.serverId === "string" ? req.query.serverId : undefined;
    const marketId = typeof req.query.marketId === "string" ? req.query.marketId : undefined;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const monitoring =
      req.query.monitoring === "1" ? true : req.query.monitoring === "0" ? false : undefined;
    const includeArchived = req.query.includeArchived === "1";
    const page = Math.max(1, Number(req.query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 25)));
    const sort = typeof req.query.sort === "string" ? req.query.sort : "domainName";
    const order = req.query.order === "desc" ? "desc" : "asc";

    const where: Prisma.WebsiteWhereInput = {
      ...(includeArchived ? {} : { archived: false }),
      ...(serverId ? { pleskServerId: serverId } : { pleskServerId: { not: null } }),
      ...(marketId ? { marketId } : {}),
      ...(monitoring === undefined ? {} : { monitoringEnabled: monitoring }),
      ...(status === "SUSPENDED" || status === "ACTIVE" || status === "DISABLED" || status === "UNKNOWN"
        ? { hostingStatus: status }
        : {}),
      ...(q
        ? {
            OR: [
              { domainName: { contains: q, mode: "insensitive" } },
              { title: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
              { subscriptionName: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const sortMap: Record<string, Prisma.WebsiteOrderByWithRelationInput> = {
      domainName: { domainName: order },
      title: { title: order },
      lastScanAt: { lastScanAt: order },
      nextScanAt: { nextScanAt: order },
      lastHealthScore: { lastHealthScore: order },
      hostingStatus: { hostingStatus: order },
      updatedAt: { updatedAt: order },
    };

    const [total, items] = await Promise.all([
      prisma.website.count({ where }),
      prisma.website.findMany({
        where,
        orderBy: sortMap[sort] ?? { domainName: order },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          pleskServer: { select: { id: true, displayName: true, hostname: true, useMock: true } },
          market: { select: { id: true, name: true, code: true } },
          assignedDeveloper: { select: { id: true, email: true, name: true } },
        },
      }),
    ]);

    res.json({
      total,
      page,
      pageSize,
      items: items.map((w) => ({
        id: w.id,
        domain: w.domainName ?? w.name,
        title: w.title ?? w.name,
        baseUrl: w.baseUrl,
        server: w.pleskServer,
        subscription: w.subscriptionName,
        hostingStatus: w.hostingStatus,
        archived: w.archived,
        monitoringEnabled: w.monitoringEnabled,
        scanFrequency: w.scanFrequency,
        lastScanAt: w.lastScanAt,
        nextScanAt: w.nextScanAt,
        healthScore: w.lastHealthScore,
        openFindingCount: w.openFindingCount,
        lastRegressionCount: w.lastRegressionCount,
        severity: {
          critical: w.lastCriticalCount,
          serious: w.lastSeriousCount,
          moderate: w.lastModerateCount,
          minor: w.lastMinorCount,
        },
        assignedDeveloper: w.assignedDeveloper,
        market: w.market,
        tags: w.tags,
        hasWordpress: w.hasWordpress,
        isAlias: w.isAlias,
      })),
    });
  });

  const bulkSchema = z.object({
    websiteIds: z.array(z.string().min(1)).min(1).max(cfg.bulkScanMaxBatch),
    action: z.enum([
      "queue_scans",
      "enable_monitoring",
      "disable_monitoring",
      "assign_developer",
      "set_frequency",
      "set_tags",
      "export",
    ]),
    assignedDeveloperId: z.string().nullable().optional(),
    scanFrequency: z
      .enum(["MANUAL", "DAILY", "WEEKLY", "BIWEEKLY", "MONTHLY", "QUARTERLY", "CUSTOM"])
      .optional(),
    tags: z.array(z.string().max(64)).max(40).optional(),
  });

  router.post("/inventory/bulk", requirePermission("plesk:inventory:manage", cfg), async (req, res) => {
    const parsed = bulkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: `Invalid bulk payload (max ${cfg.bulkScanMaxBatch} ids per request)`,
        details: parsed.error.flatten(),
      });
      return;
    }
    const { websiteIds, action } = parsed.data;
    const sites = await prisma.website.findMany({
      where: { id: { in: websiteIds }, archived: false },
    });

    if (action === "export") {
      res.json({
        exportedAt: new Date().toISOString(),
        count: sites.length,
        rows: sites.map((s) => ({
          id: s.id,
          domain: s.domainName,
          baseUrl: s.baseUrl,
          hostingStatus: s.hostingStatus,
          monitoringEnabled: s.monitoringEnabled,
          scanFrequency: s.scanFrequency,
          lastHealthScore: s.lastHealthScore,
          tags: s.tags,
        })),
      });
      return;
    }

    if (action === "enable_monitoring" || action === "disable_monitoring") {
      await prisma.website.updateMany({
        where: { id: { in: sites.map((s) => s.id) } },
        data: { monitoringEnabled: action === "enable_monitoring" },
      });
      res.json({ updated: sites.length, action });
      return;
    }

    if (action === "assign_developer") {
      await prisma.website.updateMany({
        where: { id: { in: sites.map((s) => s.id) } },
        data: { assignedDeveloperId: parsed.data.assignedDeveloperId ?? null },
      });
      res.json({ updated: sites.length, action });
      return;
    }

    if (action === "set_frequency") {
      const freq = parsed.data.scanFrequency ?? "MANUAL";
      await prisma.website.updateMany({
        where: { id: { in: sites.map((s) => s.id) } },
        data: { scanFrequency: freq as ScanFrequency },
      });
      res.json({ updated: sites.length, action, scanFrequency: freq });
      return;
    }

    if (action === "set_tags") {
      const tags = parsed.data.tags ?? [];
      for (const s of sites) {
        await prisma.website.update({ where: { id: s.id }, data: { tags } });
      }
      res.json({ updated: sites.length, action, tags });
      return;
    }

    // queue_scans — concurrency guard via batch size + existing WORKER_CONCURRENCY
    const requestedById = req.user?.id === "dev-open-auth" ? null : req.user?.id ?? null;
    const queued: string[] = [];
    const failed: { websiteId: string; error: string }[] = [];

    for (const site of sites) {
      try {
        const validated = await assertSafeTargetUrl(site.baseUrl);
        if (!validated.ok) {
          failed.push({ websiteId: site.id, error: validated.error });
          continue;
        }
        if (!tryConsumeDomainBudget(cfg, validated.url)) {
          failed.push({ websiteId: site.id, error: "Domain rate limited" });
          continue;
        }
        const maxPages = clampMaxPages(cfg, 15);
        const job = await prisma.scanJob.create({
          data: {
            status: ScanJobStatus.QUEUED,
            targetUrl: validated.url,
            websiteId: site.id,
            requestedById,
            configJson: {
              url: validated.url,
              crawlSite: true,
              maxPages,
              source: "plesk-inventory-bulk",
            },
            progressMessage: "Queued from inventory bulk action",
            progressPhase: "init",
          },
        });
        const bullJobId = await enqueueScanJob(cfg, job.id);
        await prisma.scanJob.update({ where: { id: job.id }, data: { bullJobId } });
        queued.push(job.id);
      } catch (e) {
        failed.push({
          websiteId: site.id,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }

    res.status(202).json({
      action,
      queuedCount: queued.length,
      jobIds: queued,
      failed,
      note: `Batch capped at ${cfg.bulkScanMaxBatch}; worker concurrency remains WORKER_CONCURRENCY (do not launch hundreds of browsers at once).`,
    });
  });

  return router;
}
