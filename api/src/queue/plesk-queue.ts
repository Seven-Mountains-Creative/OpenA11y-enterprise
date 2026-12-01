import { Queue } from "bullmq";
import type { ApiConfig } from "../config.js";
import { getRedisConnection } from "./scan-queue.js";

export const PLESK_SYNC_JOB_NAME = "plesk-sync";

export interface PleskSyncQueuePayload {
  /** Server id only — never embed credentials in the job payload. */
  pleskServerId: string;
  syncRunId: string;
}

let queue: Queue<PleskSyncQueuePayload> | null = null;

export function getPleskSyncQueue(cfg: ApiConfig): Queue<PleskSyncQueuePayload> {
  if (!queue) {
    const conn = getRedisConnection(cfg.redisUrl);
    queue = new Queue<PleskSyncQueuePayload>(cfg.pleskSyncQueueName, {
      connection: conn,
      defaultJobOptions: {
        removeOnComplete: 50,
        removeOnFail: 100,
        attempts: 2,
        backoff: { type: "exponential", delay: 10_000 },
      },
    });
  }
  return queue;
}

export async function enqueuePleskSync(
  cfg: ApiConfig,
  payload: PleskSyncQueuePayload
): Promise<string> {
  const q = getPleskSyncQueue(cfg);
  const job = await q.add(PLESK_SYNC_JOB_NAME, payload, {
    jobId: `plesk-sync-${payload.syncRunId}`,
  });
  return String(job.id);
}

export async function closePleskQueue(): Promise<void> {
  if (queue) {
    await queue.close();
    queue = null;
  }
}
