import type { ScanPhase } from "@global-wcag/shared";
import { apiRoot, apiSend } from "./api.js";

export type RescanResponse = {
  opportunityId: string;
  prospectId: string;
  jobId: string;
  previousJobId: string | null;
  targetUrl: string;
};

export async function requestOpportunityRescan(opportunityId: string): Promise<RescanResponse> {
  return apiSend<RescanResponse>("POST", `/api/v1/sales/opportunities/${opportunityId}/rescan`, {
    authorizedAcknowledgement: true,
  });
}

/** Poll job until complete; only invoke onProgress when phase/message/status change. */
export async function waitJobWithLogs(
  jobId: string,
  onProgress: (phase: ScanPhase, message: string) => void
): Promise<void> {
  let delay = 1000;
  let lastKey = "";
  for (;;) {
    const res = await fetch(`${apiRoot()}/api/v1/scans/${jobId}`, { credentials: "include" });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error ?? res.statusText);
    }
    const job = (await res.json()) as {
      status: string;
      progressPhase?: ScanPhase;
      progressMessage?: string;
      errorMessage?: string;
    };
    const phase = job.progressPhase ?? "init";
    const message = job.progressMessage ?? job.status;
    const key = `${job.status}|${phase}|${message}`;
    if (key !== lastKey) {
      lastKey = key;
      onProgress(phase, message);
    }
    if (job.status === "COMPLETED") return;
    if (job.status === "FAILED" || job.status === "CANCELLED") {
      throw new Error(job.errorMessage ?? `Scan ${job.status.toLowerCase()}`);
    }
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(4000, delay + 250);
  }
}
