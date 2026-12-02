import { Queue } from "bullmq";
import { Redis } from "ioredis";
import type { ApiConfig } from "../config.js";

export const SCAN_JOB_NAME = "run-accessibility-scan";

export interface ScanQueuePayload {
  scanJobId: string;
}

let connection: Redis | null = null;
let queue: Queue<ScanQueuePayload> | null = null;

export function getRedisConnection(redisUrl: string): Redis {
  if (!connection) {
    connection = new Redis(redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    });
  }
  return connection;
}

export function getScanQueue(cfg: ApiConfig): Queue<ScanQueuePayload> {
  if (!queue) {
    const conn = getRedisConnection(cfg.redisUrl);
    queue = new Queue<ScanQueuePayload>(cfg.scanQueueName, {
      connection: conn,
      defaultJobOptions: {
        removeOnComplete: 100,
        removeOnFail: 200,
        attempts: 2,
        backoff: { type: "exponential", delay: 5_000 },
      },
    });
  }
  return queue;
}

export async function enqueueScanJob(cfg: ApiConfig, scanJobId: string): Promise<string> {
  const q = getScanQueue(cfg);
  const job = await q.add(SCAN_JOB_NAME, { scanJobId }, { jobId: scanJobId });
  return String(job.id);
}

/** Remove a waiting/delayed BullMQ job (best-effort). Used when cancelling QUEUED scans. */
export async function removeQueuedScanJob(cfg: ApiConfig, scanJobId: string): Promise<boolean> {
  const q = getScanQueue(cfg);
  try {
    const removed = await q.remove(scanJobId);
    return removed > 0;
  } catch {
    return false;
  }
}

export async function closeQueue(): Promise<void> {
  if (queue) {
    await queue.close();
    queue = null;
  }
  if (connection) {
    await connection.quit();
    connection = null;
  }
}
