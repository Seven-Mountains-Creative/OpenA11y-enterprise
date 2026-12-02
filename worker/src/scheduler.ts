import {
  prisma,
  ScanJobStatus,
  ScheduledJobKind,
  ScheduledJobStatus,
} from "@global-wcag/database";
import { IN_FLIGHT_SCAN_STATUSES } from "@global-wcag/shared";
import { Queue } from "bullmq";
import type { Redis } from "ioredis";

export const MONITORING_QUEUE_NAME = process.env.MONITORING_QUEUE_NAME ?? "scheduled-monitoring";
export const MONITORING_JOB_NAME = "run-scheduled-monitor";
export const SCHEDULER_TICK_JOB = "scheduler-tick";

export interface MonitorJobPayload {
  websiteId: string;
  scheduledJobId: string;
}

export interface TickPayload {
  scheduledJobId?: string;
}

const maxSitesPerTick = Math.max(1, Number(process.env.MONITORING_MAX_SITES_PER_TICK ?? 10));
const pleskSyncStaleHours = Math.max(1, Number(process.env.PLESK_SYNC_STALE_HOURS ?? 24));

/**
 * Periodic tick: enqueue due monitored sites (budgeted) and due Plesk syncSchedule servers.
 */
export async function runSchedulerTick(deps: {
  redis: Redis;
  scanQueueName: string;
  pleskQueueName: string;
  monitoringQueue: Queue<MonitorJobPayload>;
}): Promise<{ sitesEnqueued: number; pleskEnqueued: number }> {
  const now = new Date();
  let sitesEnqueued = 0;
  let pleskEnqueued = 0;

  const dueSites = await prisma.website.findMany({
    where: {
      archived: false,
      monitoringEnabled: true,
      OR: [{ nextScanAt: { lte: now } }, { nextScanAt: null, lastScanAt: null }],
      scanFrequency: { not: "MANUAL" },
    },
    include: { monitoringConfig: true },
    take: maxSitesPerTick,
    orderBy: { nextScanAt: "asc" },
  });

  for (const site of dueSites) {
    if (site.monitoringConfig && site.monitoringConfig.enabled === false) continue;

    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const budget = site.monitoringConfig?.dailyScanBudget ?? 1;
    const todayJobs = await prisma.scanJob.findMany({
      where: { websiteId: site.id, createdAt: { gte: startOfDay } },
      select: { configJson: true },
    });
    const todayCount = todayJobs.filter((j) => {
      const c = (j.configJson ?? {}) as Record<string, unknown>;
      return c.source === "scheduled-monitoring";
    }).length;
    if (todayCount >= budget) continue;

    const scheduled = await prisma.scheduledJob.create({
      data: {
        kind: ScheduledJobKind.SITE_MONITOR,
        status: ScheduledJobStatus.QUEUED,
        websiteId: site.id,
        payloadJson: { websiteId: site.id },
      },
    });

    await deps.monitoringQueue.add(
      MONITORING_JOB_NAME,
      { websiteId: site.id, scheduledJobId: scheduled.id },
      { jobId: `monitor-${site.id}-${scheduled.id}` }
    );
    sitesEnqueued += 1;

    // Push nextScanAt forward immediately so tick does not re-enqueue before worker runs.
    const pushMs = 60 * 60 * 1000;
    await prisma.website.update({
      where: { id: site.id },
      data: { nextScanAt: new Date(now.getTime() + pushMs) },
    });
  }

  // Thin Plesk syncSchedule executor: servers with schedule set and stale lastSyncAt.
  const servers = await prisma.pleskServer.findMany({
    where: { syncSchedule: { not: null } },
  });
  const staleBefore = new Date(now.getTime() - pleskSyncStaleHours * 3600_000);
  const scanConnection = deps.redis;
  const { Queue: BQ } = await import("bullmq");
  const pleskQueue = new BQ(deps.pleskQueueName, { connection: scanConnection });

  for (const server of servers) {
    if (!server.syncSchedule) continue;
    if (server.lastSyncAt && server.lastSyncAt > staleBefore) continue;
    if (!isScheduleDue(server.syncSchedule, server.lastSyncAt, now)) continue;

    const syncRun = await prisma.pleskSyncRun.create({
      data: { pleskServerId: server.id, status: "QUEUED" },
    });
    const scheduled = await prisma.scheduledJob.create({
      data: {
        kind: ScheduledJobKind.PLESK_SYNC,
        status: ScheduledJobStatus.QUEUED,
        pleskServerId: server.id,
        payloadJson: { syncRunId: syncRun.id },
      },
    });
    const job = await pleskQueue.add(
      "plesk-sync",
      { pleskServerId: server.id, syncRunId: syncRun.id },
      { jobId: `plesk-sync-${syncRun.id}` }
    );
    await prisma.pleskSyncRun.update({
      where: { id: syncRun.id },
      data: { bullJobId: String(job.id) },
    });
    await prisma.scheduledJob.update({
      where: { id: scheduled.id },
      data: { bullJobId: String(job.id), status: ScheduledJobStatus.COMPLETED, finishedAt: new Date() },
    });
    pleskEnqueued += 1;
  }

  await pleskQueue.close();
  return { sitesEnqueued, pleskEnqueued };
}

/** Minimal schedule helper: "daily", "weekly", or cron "m h * * *". */
export function isScheduleDue(schedule: string, lastSyncAt: Date | null, now: Date): boolean {
  const s = schedule.trim().toLowerCase();
  if (!lastSyncAt) return true;
  const ageMs = now.getTime() - lastSyncAt.getTime();
  if (s === "daily" || s.includes("0 * * *")) return ageMs >= 24 * 3600_000;
  if (s === "weekly") return ageMs >= 7 * 24 * 3600_000;
  if (s === "hourly") return ageMs >= 3600_000;
  // Generic cron "M H * * *" → treat as daily once past that hour if last sync yesterday+
  const m = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\*$/.exec(s);
  if (m) {
    const hour = Number(m[2]);
    if (now.getHours() < hour) return false;
    return ageMs >= 20 * 3600_000;
  }
  return ageMs >= 24 * 3600_000;
}

export async function enqueueSiteMonitorScan(opts: {
  websiteId: string;
  scheduledJobId: string;
  scanQueue: Queue<{ scanJobId: string }>;
  scanJobName: string;
}): Promise<string> {
  const site = await prisma.website.findUnique({
    where: { id: opts.websiteId },
    include: { monitoringConfig: true },
  });
  if (!site || site.archived || !site.monitoringEnabled) {
    await prisma.scheduledJob.update({
      where: { id: opts.scheduledJobId },
      data: {
        status: ScheduledJobStatus.SKIPPED,
        finishedAt: new Date(),
        errorMessage: "Site not eligible for monitoring",
      },
    });
    throw new Error("Site not eligible for monitoring");
  }

  const inFlight = await prisma.scanJob.findFirst({
    where: {
      websiteId: site.id,
      status: { in: [...IN_FLIGHT_SCAN_STATUSES] as ScanJobStatus[] },
    },
    select: { id: true, status: true },
  });
  if (inFlight) {
    await prisma.scheduledJob.update({
      where: { id: opts.scheduledJobId },
      data: {
        status: ScheduledJobStatus.SKIPPED,
        finishedAt: new Date(),
        errorMessage: `Skipped: scan already ${inFlight.status} (${inFlight.id})`,
      },
    });
    return inFlight.id;
  }

  await prisma.scheduledJob.update({
    where: { id: opts.scheduledJobId },
    data: { status: ScheduledJobStatus.ACTIVE, startedAt: new Date() },
  });

  const maxPages = site.monitoringConfig?.maxPages ?? 15;
  const crawlSite = site.monitoringConfig?.crawlSite ?? true;

  const job = await prisma.scanJob.create({
    data: {
      status: ScanJobStatus.QUEUED,
      targetUrl: site.baseUrl,
      websiteId: site.id,
      configJson: {
        url: site.baseUrl,
        crawlSite,
        maxPages,
        source: "scheduled-monitoring",
        emailReportToRep: false,
      },
      progressMessage: "Queued by scheduled-monitoring",
      progressPhase: "init",
    },
  });

  const bullJobId = await opts.scanQueue.add(
    opts.scanJobName,
    { scanJobId: job.id },
    { jobId: job.id }
  );
  await prisma.scanJob.update({
    where: { id: job.id },
    data: { bullJobId: String(bullJobId.id) },
  });
  await prisma.scheduledJob.update({
    where: { id: opts.scheduledJobId },
    data: {
      status: ScheduledJobStatus.COMPLETED,
      finishedAt: new Date(),
      bullJobId: String(bullJobId.id),
      payloadJson: { websiteId: site.id, scanJobId: job.id },
    },
  });
  return job.id;
}
