import type { ScanReport } from "@global-wcag/shared";
import cors from "cors";
import express from "express";
import { chromium } from "playwright";
import { suggestAutoFixes } from "./autofix.js";
import { runScan } from "./scan-runner.js";
import { runScanOptionsFromBody } from "./scan-request.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "12mb" }));

const PORT = Number(process.env.PORT ?? 8787);
const SCANNER_API_KEY = process.env.SCANNER_API_KEY;

app.use((req, res, next) => {
  if (!SCANNER_API_KEY) {
    next();
    return;
  }
  if (req.path === "/health" || (req.method === "GET" && req.path === "/")) {
    next();
    return;
  }
  const sent = req.header("x-gwcag-key");
  if (sent !== SCANNER_API_KEY) {
    res.status(401).json({ error: "Invalid or missing X-GWCAG-Key" });
    return;
  }
  next();
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "open-a11y-crawler", version: "0.1.0" });
});

/** Browser-friendly root — crawler API only; dashboard runs on a separate port. */
app.get("/", (_req, res) => {
  res.type("html").send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>OpenA11y Crawler API</title>
<style>
  body{font-family:system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;line-height:1.5}
  code{background:#f3f4f6;padding:.1em .35em;border-radius:4px}
  a{color:#0369a1}
</style>
</head>
<body>
  <h1>OpenA11y Crawler (API)</h1>
  <p>This port serves the <strong>crawler/scanner</strong> (Playwright + axe). The <strong>dashboard UI</strong> is a separate dev server in the same repo.</p>
  <p><strong>Open the dashboard:</strong> from the monorepo root run <code>npm run dev</code>, or <code>npm run dashboard:dev</code> — usually <code>http://localhost:5173</code>.</p>
  <p><strong>Health:</strong> <a href="/health"><code>GET /health</code></a></p>
  <p><strong>Scan (JSON):</strong> <code>POST /api/v1/scan</code> with body <code>{"url":"https://…"}</code></p>
  <p><strong>Scan (stream):</strong> <code>POST /api/v1/scan/stream</code> — NDJSON progress lines.</p>
</body>
</html>`);
});

function validateScanUrl(body: unknown): string | null {
  const url = typeof (body as { url?: string })?.url === "string" ? (body as { url: string }).url : "";
  if (!url || !/^https?:\/\//i.test(url)) {
    return null;
  }
  return url;
}

app.post("/api/v1/scan", async (req, res) => {
  const url = validateScanUrl(req.body);
  if (!url) {
    res.status(400).json({ error: "Provide a valid `url` (http/https)." });
    return;
  }
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  try {
    const report = await runScan(
      browser,
      runScanOptionsFromBody(url, req.body as Record<string, unknown> | undefined)
    );
    res.json(report);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: message });
  } finally {
    await browser.close();
  }
});

/**
 * NDJSON stream: one JSON object per line.
 * - `{ "type": "progress", "phase", "message", "at", "detail?" }`
 * - `{ "type": "heartbeat", "at" }` every ~8s while work continues
 * - `{ "type": "complete", "report" }` on success
 * - `{ "type": "error", "message" }` on failure
 */
app.post("/api/v1/scan/stream", async (req, res) => {
  const url = validateScanUrl(req.body);
  if (!url) {
    res.status(400).json({ error: "Provide a valid `url` (http/https)." });
    return;
  }

  res.status(200);
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no");
  req.setTimeout(0);
  res.setTimeout(0);

  const send = (obj: object) => {
    res.write(`${JSON.stringify(obj)}\n`);
  };

  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  const hb = setInterval(() => {
    send({ type: "heartbeat", at: new Date().toISOString() });
  }, 8000);

  try {
    send({ type: "log", message: "Browser started; beginning scan…", at: new Date().toISOString() });
    const report = await runScan(
      browser,
      runScanOptionsFromBody(url, req.body as Record<string, unknown> | undefined, {
        onProgress: (p) => send({ type: "progress", ...p }),
      })
    );
    send({ type: "complete", report });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    send({ type: "error", message, at: new Date().toISOString() });
  } finally {
    clearInterval(hb);
    await browser.close().catch(() => {});
    res.end();
  }
});

/** Dashboard and API clients use scan report JSON as the canonical artifact */
app.post("/api/v1/scan/autofix-hints", (req, res) => {
  const issues = req.body?.issues;
  if (!Array.isArray(issues)) {
    res.status(400).json({ error: "Provide `{ issues: ScanIssue[] }` from a scan report." });
    return;
  }
  res.json({ suggestions: suggestAutoFixes(issues) });
});

app.post("/api/v1/scan/export", async (req, res) => {
  const report = req.body as ScanReport;
  if (!report?.scanId) {
    res.status(400).json({ error: "Expected full ScanReport JSON in body." });
    return;
  }
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Content-Disposition", `attachment; filename="wcag-scan-${report.scanId}.json"`);
  res.send(JSON.stringify(report, null, 2));
});

app.listen(PORT, () => {
  console.log(`Global WCAG scanner listening on http://localhost:${PORT}`);
});
