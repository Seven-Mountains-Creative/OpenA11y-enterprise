import type { ScanPhase, ScanReport } from "@global-wcag/shared";

/** Empty string → same-origin (Vite proxy to API). Set VITE_SCANNER_URL for direct API host. */
const base = (import.meta.env.VITE_SCANNER_URL as string | undefined) ?? "";
const apiKey = import.meta.env.VITE_SCANNER_KEY ?? "";
/** Default on — use enterprise queued API when available. Set VITE_USE_JOB_QUEUE=0 for legacy NDJSON. */
const useJobQueue = import.meta.env.VITE_USE_JOB_QUEUE !== "0";

function apiRoot(): string {
  return base.replace(/\/$/, "");
}

function headers(extra?: Record<string, string>): HeadersInit {
  return {
    "Content-Type": "application/json",
    ...(apiKey ? { "X-GWCAG-Key": apiKey } : {}),
    ...extra,
  };
}

let cachedCsrf: string | null = null;

/** Drop cached CSRF (e.g. after 403) so the next mutation re-fetches. */
export function clearCsrfToken(): void {
  cachedCsrf = null;
}

/** Fetch CSRF token for cookie-session mutating requests (double-submit). */
export async function ensureCsrfToken(force = false): Promise<string | null> {
  if (cachedCsrf && !force) return cachedCsrf;
  try {
    const res = await fetch(`${apiRoot()}/api/v1/auth/csrf`, { credentials: "include" });
    if (!res.ok) return null;
    const data = (await res.json()) as { csrfToken?: string };
    cachedCsrf = data.csrfToken ?? null;
    return cachedCsrf;
  } catch {
    return null;
  }
}

async function mutatingHeaders(extra?: Record<string, string>): Promise<HeadersInit> {
  const csrf = await ensureCsrfToken();
  return headers({
    ...(csrf ? { "X-CSRF-Token": csrf } : {}),
    ...extra,
  });
}

export type PdfKind = "executive" | "technical";

/** Download server-generated PDF for an authorized job (session cookie). */
export async function downloadJobPdf(jobId: string, kind: PdfKind): Promise<void> {
  const res = await fetch(`${apiRoot()}/api/v1/scans/${jobId}/reports/${kind}.pdf`, {
    credentials: "include",
    headers: headers(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `opena11y-${kind}-${jobId}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Optional fields forwarded to the scanner (Cloudflare / WAF tuning). */
export interface RemoteScanBridge {
  captureScreenshots?: boolean;
  userAgent?: string;
  extraHeaders?: Record<string, string>;
  navigationWaitUntil?: "commit" | "domcontentloaded" | "load" | "networkidle";
  navigationTimeoutMs?: number;
  reloadTimeoutMs?: number;
  pleskInterstitialBypass?: boolean;
  pleskTrustTechnicalDomain?: boolean;
  crawlSite?: boolean;
  maxPages?: number;
  followInPageLinks?: boolean;
  crawlSamplePerDuplicatePattern?: number;
}

function scanJsonBody(url: string, bridge?: RemoteScanBridge): Record<string, unknown> {
  const body: Record<string, unknown> = { url };
  if (bridge?.captureScreenshots === true) body.captureScreenshots = true;
  if (bridge?.userAgent?.trim()) body.userAgent = bridge.userAgent.trim();
  if (bridge?.extraHeaders && Object.keys(bridge.extraHeaders).length) {
    body.extraHeaders = bridge.extraHeaders;
  }
  if (bridge?.navigationWaitUntil) body.navigationWaitUntil = bridge.navigationWaitUntil;
  if (typeof bridge?.navigationTimeoutMs === "number") body.navigationTimeoutMs = bridge.navigationTimeoutMs;
  if (typeof bridge?.reloadTimeoutMs === "number") body.reloadTimeoutMs = bridge.reloadTimeoutMs;
  if (bridge?.pleskInterstitialBypass === false) body.pleskInterstitialBypass = false;
  if (bridge?.pleskTrustTechnicalDomain === false) body.pleskTrustTechnicalDomain = false;
  if (bridge?.crawlSite === false) body.crawlSite = false;
  if (typeof bridge?.maxPages === "number" && bridge.maxPages >= 1 && bridge.maxPages <= 500) {
    body.maxPages = Math.floor(bridge.maxPages);
  }
  if (bridge?.followInPageLinks === true) body.followInPageLinks = true;
  if (
    typeof bridge?.crawlSamplePerDuplicatePattern === "number" &&
    bridge.crawlSamplePerDuplicatePattern >= 1 &&
    bridge.crawlSamplePerDuplicatePattern <= 20
  ) {
    body.crawlSamplePerDuplicatePattern = Math.floor(bridge.crawlSamplePerDuplicatePattern);
  }
  return body;
}

/** One-shot sync scan (legacy). Prefer {@link runRemoteScanStream}. */
export async function runRemoteScan(url: string, bridge?: RemoteScanBridge): Promise<ScanReport> {
  const res = await fetch(`${apiRoot()}/api/v1/scan`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(scanJsonBody(url, bridge)),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  return (await res.json()) as ScanReport;
}

export type StreamLine =
  | { type: "log"; message: string; at: string }
  | { type: "progress"; phase: ScanPhase; message: string; at: string; detail?: Record<string, unknown> }
  | { type: "heartbeat"; at: string }
  | { type: "complete"; report: ScanReport }
  | { type: "error"; message: string; at?: string }
  | { type: "job"; jobId: string; at: string };

/**
 * Prefer queued job + SSE/polling when `VITE_USE_JOB_QUEUE` is not `0`.
 * Falls back to legacy NDJSON stream if enqueue endpoint is unavailable.
 */
export async function runRemoteScanStream(
  url: string,
  onLine: (line: StreamLine) => void,
  opts?: RemoteScanBridge & { signal?: AbortSignal }
): Promise<ScanReport> {
  if (useJobQueue) {
    try {
      return await runQueuedScanStream(url, onLine, opts);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Dev convenience: if API isn't up with jobs, try legacy sync stream once.
      if (/Failed to fetch|NetworkError|404|Cannot POST/i.test(msg)) {
        onLine({
          type: "log",
          message: `Job queue unavailable (${msg}); falling back to legacy stream…`,
          at: new Date().toISOString(),
        });
        return runLegacyNdjsonStream(url, onLine, opts);
      }
      throw e;
    }
  }
  return runLegacyNdjsonStream(url, onLine, opts);
}

async function runQueuedScanStream(
  url: string,
  onLine: (line: StreamLine) => void,
  opts?: RemoteScanBridge & { signal?: AbortSignal }
): Promise<ScanReport> {
  const { signal, ...bridge } = opts ?? {};
  const root = apiRoot();

  onLine({ type: "log", message: "Enqueueing scan job…", at: new Date().toISOString() });

  const createRes = await fetch(`${root}/api/v1/scans`, {
    method: "POST",
    headers: await mutatingHeaders(),
    credentials: "include",
    body: JSON.stringify(scanJsonBody(url, bridge)),
    signal,
  });

  if (!createRes.ok) {
    const err = await createRes.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? createRes.statusText);
  }

  const created = (await createRes.json()) as { jobId: string };
  onLine({ type: "job", jobId: created.jobId, at: new Date().toISOString() });
  onLine({
    type: "log",
    message: `Job ${created.jobId} queued — progress continues if you close this tab.`,
    at: new Date().toISOString(),
  });

  const report = await waitForJobReport(created.jobId, onLine, signal);
  onLine({ type: "complete", report });
  return report;
}

async function waitForJobReport(
  jobId: string,
  onLine: (line: StreamLine) => void,
  signal?: AbortSignal
): Promise<ScanReport> {
  const root = apiRoot();

  // Prefer EventSource (SSE) when same-origin (empty base / Vite proxy).
  const useSse =
    typeof EventSource !== "undefined" && (!root || root.startsWith(window.location.origin));

  if (useSse) {
    try {
      return await waitViaSse(jobId, onLine, signal);
    } catch {
      onLine({
        type: "log",
        message: "SSE unavailable — switching to status polling…",
        at: new Date().toISOString(),
      });
    }
  }

  return waitViaPolling(jobId, onLine, signal);
}

function waitViaSse(
  jobId: string,
  onLine: (line: StreamLine) => void,
  signal?: AbortSignal
): Promise<ScanReport> {
  const root = apiRoot();
  return new Promise((resolve, reject) => {
    const es = new EventSource(`${root}/api/v1/scans/${jobId}/events`, { withCredentials: true });
    const onAbort = () => {
      es.close();
      reject(new Error("Aborted"));
    };
    signal?.addEventListener("abort", onAbort);

    const finish = (fn: () => void) => {
      signal?.removeEventListener("abort", onAbort);
      es.close();
      fn();
    };

    es.addEventListener("progress", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          progressPhase?: ScanPhase;
          progressMessage?: string;
          progress?: Record<string, unknown>;
        };
        onLine({
          type: "progress",
          phase: (data.progressPhase as ScanPhase) ?? "init",
          message: data.progressMessage ?? "Working…",
          at: new Date().toISOString(),
          detail: data.progress,
        });
      } catch {
        /* ignore */
      }
    });

    es.addEventListener("complete", (ev) => {
      void (async () => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as {
            status?: string;
            errorMessage?: string;
          };
          if (data.status === "FAILED") {
            finish(() => reject(new Error(data.errorMessage ?? "Scan failed")));
            return;
          }
          const report = await fetchJobReport(jobId, signal);
          finish(() => resolve(report));
        } catch (e) {
          finish(() => reject(e));
        }
      })();
    });

    es.addEventListener("error", () => {
      // EventSource errors on auth/CORS — reject so caller can poll
      finish(() => reject(new Error("SSE connection error")));
    });
  });
}

async function waitViaPolling(
  jobId: string,
  onLine: (line: StreamLine) => void,
  signal?: AbortSignal
): Promise<ScanReport> {
  const root = apiRoot();
  let delay = 1000;
  let lastProgressKey = "";
  let lastHeartbeatAt = 0;
  for (;;) {
    if (signal?.aborted) throw new Error("Aborted");
    const res = await fetch(`${root}/api/v1/scans/${jobId}`, {
      headers: headers(),
      credentials: "include",
      signal,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error ?? res.statusText);
    }
    const job = (await res.json()) as {
      status: string;
      progressPhase?: ScanPhase;
      progressMessage?: string;
      progress?: Record<string, unknown>;
      errorMessage?: string;
    };
    const phase = (job.progressPhase as ScanPhase) ?? "init";
    const message = job.progressMessage ?? job.status;
    const progressKey = `${job.status}|${phase}|${message}`;
    if (progressKey !== lastProgressKey) {
      lastProgressKey = progressKey;
      onLine({
        type: "progress",
        phase,
        message,
        at: new Date().toISOString(),
        detail: job.progress,
      });
    } else {
      /** Sparse heartbeat only while message is unchanged — avoids activity-log spam. */
      const now = Date.now();
      if (now - lastHeartbeatAt >= 15_000) {
        lastHeartbeatAt = now;
        onLine({ type: "heartbeat", at: new Date().toISOString() });
      }
    }

    if (job.status === "COMPLETED") {
      return fetchJobReport(jobId, signal);
    }
    if (job.status === "FAILED" || job.status === "CANCELLED") {
      throw new Error(job.errorMessage ?? `Scan ${job.status.toLowerCase()}`);
    }
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(4000, delay + 250);
  }
}

async function fetchJobReport(jobId: string, signal?: AbortSignal): Promise<ScanReport> {
  const root = apiRoot();
  const res = await fetch(`${root}/api/v1/scans/${jobId}/report`, {
    headers: headers(),
    credentials: "include",
    signal,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  return (await res.json()) as ScanReport;
}

async function runLegacyNdjsonStream(
  url: string,
  onLine: (line: StreamLine) => void,
  opts?: RemoteScanBridge & { signal?: AbortSignal }
): Promise<ScanReport> {
  const { signal, ...bridge } = opts ?? {};
  const res = await fetch(`${apiRoot()}/api/v1/scan/stream`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(scanJsonBody(url, bridge)),
    signal,
  });

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    let msg = res.statusText;
    try {
      const j = JSON.parse(text) as { error?: string };
      if (j.error) msg = j.error;
    } catch {
      if (text) msg = text.slice(0, 200);
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let report: ScanReport | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const raw of parts) {
      const line = raw.trim();
      if (!line) continue;
      let obj: StreamLine;
      try {
        obj = JSON.parse(line) as StreamLine;
      } catch {
        onLine({ type: "log", message: `Non-JSON line: ${line.slice(0, 120)}`, at: new Date().toISOString() });
        continue;
      }
      onLine(obj);
      if (obj.type === "complete") {
        report = obj.report;
      }
      if (obj.type === "error") {
        throw new Error(obj.message);
      }
    }
  }

  if (!report) {
    throw new Error("Stream ended without a complete report.");
  }
  return report;
}
