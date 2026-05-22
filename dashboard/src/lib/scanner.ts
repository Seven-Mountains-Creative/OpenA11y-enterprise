import type { ScanPhase, ScanReport } from "@global-wcag/shared";

const base = import.meta.env.VITE_SCANNER_URL ?? "http://localhost:8787";
const apiKey = import.meta.env.VITE_SCANNER_KEY ?? "";

function headers(extra?: Record<string, string>): HeadersInit {
  return {
    "Content-Type": "application/json",
    ...(apiKey ? { "X-GWCAG-Key": apiKey } : {}),
    ...extra,
  };
}

/** Optional fields forwarded to the scanner (Cloudflare / WAF tuning). */
export interface RemoteScanBridge {
  captureScreenshots?: boolean;
  userAgent?: string;
  extraHeaders?: Record<string, string>;
  navigationWaitUntil?: "commit" | "domcontentloaded" | "load" | "networkidle";
  navigationTimeoutMs?: number;
  reloadTimeoutMs?: number;
  /** Default true — dismiss Plesk technical-domain interstitial when present */
  pleskInterstitialBypass?: boolean;
  /** Default true — tick “trusted 90 days” on Plesk warning */
  pleskTrustTechnicalDomain?: boolean;
  /**
   * Default true — discover same-origin URLs from sitemaps and links (multi-page scan).
   * Set false to audit only the entered URL.
   */
  crawlSite?: boolean;
  /** Max pages to audit when crawling (1–500). Default 150. */
  maxPages?: number;
  /** Default false — only sitemap (+ sampling); set true to enqueue links found on each page. */
  followInPageLinks?: boolean;
  /** 1–20; default 1 = one product URL, one event-style URL, one blog-style URL, etc. */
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

/** One-shot scan (no progress). Prefer {@link runRemoteScanStream} in the UI. */
export async function runRemoteScan(url: string, bridge?: RemoteScanBridge): Promise<ScanReport> {
  const res = await fetch(`${base.replace(/\/$/, "")}/api/v1/scan`, {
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
  | { type: "error"; message: string; at?: string };

/**
 * Streaming scan with NDJSON lines — shows live phases so long runs do not look “stuck”.
 */
export async function runRemoteScanStream(
  url: string,
  onLine: (line: StreamLine) => void,
  opts?: RemoteScanBridge & { signal?: AbortSignal }
): Promise<ScanReport> {
  const { signal, ...bridge } = opts ?? {};
  const res = await fetch(`${base.replace(/\/$/, "")}/api/v1/scan/stream`, {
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
