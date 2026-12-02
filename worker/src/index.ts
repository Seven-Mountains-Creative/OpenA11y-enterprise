import { Worker, Queue, type Job } from "bullmq";
import { Redis } from "ioredis";
import { OpportunityStatus, prisma, ScanJobStatus, type Prisma } from "@global-wcag/database";
import { runPleskServerSync } from "@global-wcag/plesk";
import {
  runScan,
  runScanOptionsFromBody,
  validateScanTargetUrl,
} from "@global-wcag/scanner";
import { deliverScanReports } from "@global-wcag/reporting";
import {
  complianceScore,
  recommendationsFromReport,
  SCORE_VERSION,
  type ScanReport,
} from "@global-wcag/shared";
import { chromium } from "playwright";
import { syncFindingsAfterScan } from "./findings-sync.js";
import {
  enqueueSiteMonitorScan,
  MONITORING_JOB_NAME,
  MONITORING_QUEUE_NAME,
  runSchedulerTick,
  SCHEDULER_TICK_JOB,
  type MonitorJobPayload,
} from "./scheduler.js";

const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
const queueName = process.env.SCAN_QUEUE_NAME ?? "accessibility-scans";
const pleskQueueName = process.env.PLESK_SYNC_QUEUE_NAME ?? "plesk-sync";
const monitoringQueueName = process.env.MONITORING_QUEUE_NAME ?? MONITORING_QUEUE_NAME;
const concurrency = Math.max(1, Number(process.env.WORKER_CONCURRENCY ?? 1));
const pleskConcurrency = Math.max(1, Number(process.env.PLESK_SYNC_CONCURRENCY ?? 1));
const monitorConcurrency = Math.max(1, Number(process.env.MONITORING_CONCURRENCY ?? 1));
const tickMs = Math.max(60_000, Number(process.env.SCHEDULER_TICK_MS ?? 300_000));
const SCAN_JOB_NAME = "run-accessibility-scan";

interface ScanQueuePayload {
  scanJobId: string;
}

interface PleskSyncPayload {
  pleskServerId: string;
  syncRunId: string;
}

async function processScanJob(job: Job<ScanQueuePayload>): Promise<void> {
  const scanJobId = job.data.scanJobId;
  const record = await prisma.scanJob.findUnique({
    where: { id: scanJobId },
    include: { requestedBy: true, report: true },
  });

  if (!record) {
    throw new Error(`ScanJob ${scanJobId} not found`);
  }
  if (record.status === ScanJobStatus.CANCELLED) {
    return;
  }

  const config = (record.configJson ?? {}) as Record<string, unknown>;
  const emailRep = config.emailReportToRep !== false;
  const recipient = emailRep ? record.requestedBy?.email : null;

  if (record.status === ScanJobStatus.COMPLETED && record.report?.reportJson) {
    if (!record.report.deliveredAt) {
      await runReportDelivery(
        scanJobId,
        record.report.reportJson as unknown as ScanReport,
        recipient
      );
    }
    return;
  }

  await prisma.scanJob.update({
    where: { id: scanJobId },
    data: {
      status: ScanJobStatus.ACTIVE,
      startedAt: record.startedAt ?? new Date(),
      progressPhase: "init",
      progressMessage: "Worker picked up job",
      errorMessage: null,
    },
  });

  const rawUrl = typeof config.url === "string" ? config.url : record.targetUrl;
  const validated = await validateScanTargetUrl(rawUrl, { followRedirects: true });
  if (!validated.ok) {
    await prisma.scanJob.update({
      where: { id: scanJobId },
      data: {
        status: ScanJobStatus.FAILED,
        errorMessage: validated.error,
        completedAt: new Date(),
        progressPhase: "error",
        progressMessage: validated.error,
      },
    });
    throw new Error(validated.error);
  }

  /** Launch must sit inside try/catch — otherwise Playwright install failures leave ScanJob ACTIVE forever. */
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });

    const report = await runScan(
      browser,
      runScanOptionsFromBody(validated.url, config, {
        onProgress: (p) => {
          void prisma.scanJob
            .update({
              where: { id: scanJobId },
              data: {
                progressPhase: p.phase,
                progressMessage: p.message,
                progressJson: p as unknown as Prisma.InputJsonValue,
              },
            })
            .catch(() => {});
        },
      })
    );

    await persistReport(scanJobId, report, record.websiteId);
    await syncFindingsAfterScan({
      scanJobId,
      websiteId: record.websiteId,
      report,
      scoreVersion: SCORE_VERSION,
    }).catch((e) => console.error("[worker] findings sync failed:", e));
    await runReportDelivery(scanJobId, report, recipient);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await prisma.scanJob.update({
      where: { id: scanJobId },
      data: {
        status: ScanJobStatus.FAILED,
        errorMessage: message,
        completedAt: new Date(),
        progressPhase: "error",
        progressMessage: message,
      },
    });
    throw e;
  } finally {
    await browser?.close().catch(() => {});
  }
}

async function persistReport(
  scanJobId: string,
  report: ScanReport,
  websiteId: string | null
): Promise<void> {
  const score = complianceScore(report);
  const byImpact = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  for (const issue of report.issues) {
    const impact = String(issue.impact ?? "").toLowerCase();
    if (impact in byImpact) {
      byImpact[impact as keyof typeof byImpact] += 1;
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.reportArtifact.upsert({
      where: { scanJobId },
      create: {
        scanJobId,
        scanId: report.scanId,
        reportJson: report as unknown as Prisma.InputJsonValue,
        issueCount: report.issues.length,
        score,
        scoreVersion: SCORE_VERSION,
        storagePath: null,
      },
      update: {
        scanId: report.scanId,
        reportJson: report as unknown as Prisma.InputJsonValue,
        issueCount: report.issues.length,
        score,
        scoreVersion: SCORE_VERSION,
      },
    });
    await tx.scanJob.update({
      where: { id: scanJobId },
      data: {
        status: ScanJobStatus.COMPLETED,
        completedAt: new Date(),
        progressPhase: "complete",
        progressMessage: `Completed with ${report.issues.length} issue(s); generating PDFs…`,
      },
    });
    if (websiteId) {
      await tx.website.update({
        where: { id: websiteId },
        data: {
          lastScanAt: new Date(),
          lastHealthScore: score,
          lastCriticalCount: byImpact.critical,
          lastSeriousCount: byImpact.serious,
          lastModerateCount: byImpact.moderate,
          lastMinorCount: byImpact.minor,
        },
      });
    }
  });
}

async function runReportDelivery(
  scanJobId: string,
  report: ScanReport,
  recipientEmail?: string | null
): Promise<void> {
  const artifact = await prisma.reportArtifact.findUnique({ where: { scanJobId } });
  if (!artifact) return;
  if (artifact.deliveredAt && artifact.executivePdfKey && artifact.technicalPdfKey) {
    return;
  }

  await prisma.reportArtifact.update({
    where: { scanJobId },
    data: { deliveryAttempts: { increment: 1 } },
  });

  try {
    await prisma.scanJob.update({
      where: { id: scanJobId },
      data: {
        progressPhase: "evidence",
        progressMessage: "Generating PDF reports…",
      },
    });

    const delivery = await deliverScanReports({
      scanJobId,
      report,
      recipientEmail,
    });

    await prisma.reportArtifact.update({
      where: { scanJobId },
      data: {
        executivePdfKey: delivery.executiveKey,
        technicalPdfKey: delivery.technicalKey,
        storagePath: delivery.executiveKey,
        emailStatus: delivery.emailStatus,
        emailMessageId: delivery.emailMessageId,
        emailError: delivery.emailError,
        emailSentAt: delivery.emailStatus === "sent" ? new Date() : null,
        deliveredAt: new Date(),
      },
    });

    await prisma.scanJob.update({
      where: { id: scanJobId },
      data: {
        progressPhase: "complete",
        progressMessage: `Reports ready (email: ${delivery.emailStatus})`,
      },
    });

    const recommendations = recommendationsFromReport(report);
    await prisma.salesOpportunity.updateMany({
      where: { scanJobId },
      data: {
        status:
          delivery.emailStatus === "sent"
            ? OpportunityStatus.REPORT_SENT
            : OpportunityStatus.SCAN_COMPLETE,
        recommendedServices: recommendations as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await prisma.reportArtifact.update({
      where: { scanJobId },
      data: {
        emailStatus: "failed",
        emailError: message,
      },
    });
    await prisma.scanJob.update({
      where: { id: scanJobId },
      data: {
        progressMessage: `Scan complete; report delivery failed: ${message}`,
      },
    });
    console.error(`[worker] report delivery failed for ${scanJobId}:`, message);
  }
}

async function processPleskSync(job: Job<PleskSyncPayload>): Promise<void> {
  const { pleskServerId, syncRunId } = job.data;
  console.log(`[worker] plesk-sync start server=${pleskServerId} run=${syncRunId}`);
  const result = await runPleskServerSync({ pleskServerId, syncRunId });
  console.log(
    `[worker] plesk-sync done seen=${result.domainsSeen} +${result.createdCount} ~${result.updatedCount} archive=${result.archivedCount}`
  );
}

const connection = new Redis(redisUrl, {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
});

const scanQueue = new Queue<ScanQueuePayload>(queueName, { connection });
type MonitoringQueuePayload = MonitorJobPayload | Record<string, never>;

const monitoringQueue = new Queue<MonitoringQueuePayload>(monitoringQueueName, { connection });

const scanWorker = new Worker<ScanQueuePayload>(queueName, processScanJob, {
  connection,
  concurrency,
});

const pleskWorker = new Worker<PleskSyncPayload>(pleskQueueName, processPleskSync, {
  connection,
  concurrency: pleskConcurrency,
});

const monitoringWorker = new Worker<MonitoringQueuePayload>(
  monitoringQueueName,
  async (job) => {
    if (job.name === SCHEDULER_TICK_JOB) {
      const result = await runSchedulerTick({
        redis: connection,
        scanQueueName: queueName,
        pleskQueueName,
        monitoringQueue: monitoringQueue as Queue<MonitorJobPayload>,
      });
      console.log(
        `[worker] scheduler tick sites=${result.sitesEnqueued} plesk=${result.pleskEnqueued}`
      );
      return;
    }
    const data = job.data as MonitorJobPayload;
    await enqueueSiteMonitorScan({
      websiteId: data.websiteId,
      scheduledJobId: data.scheduledJobId,
      scanQueue,
      scanJobName: SCAN_JOB_NAME,
    });
  },
  { connection, concurrency: monitorConcurrency }
);

scanWorker.on("ready", () => {
  console.log(`OpenA11y scan worker ready (queue=${queueName}, concurrency=${concurrency})`);
});
pleskWorker.on("ready", () => {
  console.log(`OpenA11y plesk-sync worker ready (queue=${pleskQueueName})`);
});
monitoringWorker.on("ready", () => {
  console.log(`OpenA11y monitoring worker ready (queue=${monitoringQueueName})`);
});

scanWorker.on("failed", (job, err) => {
  console.error(`Scan job ${job?.id} failed:`, err.message);
});
pleskWorker.on("failed", (job, err) => {
  console.error(`Plesk sync ${job?.id} failed:`, err.message);
});
monitoringWorker.on("failed", (job, err) => {
  console.error(`Monitoring job ${job?.id} failed:`, err.message);
});

// Repeatable scheduler tick — spreads monitoring load; does not launch browsers itself.
void monitoringQueue
  .add(SCHEDULER_TICK_JOB, {}, { repeat: { every: tickMs }, jobId: "scheduler-tick" })
  .then(() => console.log(`[worker] scheduler tick every ${tickMs}ms`))
  .catch((e) => console.error("[worker] failed to register scheduler tick", e));

async function shutdown() {
  await scanWorker.close();
  await pleskWorker.close();
  await monitoringWorker.close();
  await scanQueue.close();
  await monitoringQueue.close();
  await connection.quit();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

// Liveness for orchestration (does not prove Redis/DB — use admin health for deep checks).
const healthPort = Number(process.env.WORKER_HEALTH_PORT ?? 0);
if (healthPort > 0) {
  import("node:http")
    .then(({ createServer }) => {
      createServer((_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            service: "open-a11y-worker",
            queues: { scan: queueName, plesk: pleskQueueName, monitoring: monitoringQueueName },
          })
        );
      }).listen(healthPort, "0.0.0.0", () => {
        console.log(`[worker] health listening on :${healthPort}`);
      });
    })
    .catch((e) => console.error("[worker] health server failed", e));
}
