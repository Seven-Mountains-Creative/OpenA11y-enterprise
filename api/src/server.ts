import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { loadApiConfig } from "./config.js";
import { log } from "./lib/log.js";
import { createAuthMiddleware } from "./middleware/auth.js";
import { createCsrfMiddleware } from "./middleware/csrf.js";
import { createRateLimiter } from "./middleware/rate-limit.js";
import { createSecurityHeadersMiddleware } from "./middleware/security-headers.js";
import { closePleskQueue } from "./queue/plesk-queue.js";
import { closeQueue } from "./queue/scan-queue.js";
import { adminRoutes } from "./routes/admin.js";
import { authRoutes } from "./routes/auth.js";
import { marketRoutes } from "./routes/markets.js";
import { monitoringRoutes } from "./routes/monitoring.js";
import { pleskRoutes } from "./routes/plesk.js";
import { remediationRoutes } from "./routes/remediation.js";
import { salesRoutes } from "./routes/sales.js";
import { scanRoutes } from "./routes/scans.js";
import { srPreviewRoutes } from "./routes/sr-preview.js";

const cfg = loadApiConfig();
const app = express();

app.set("trust proxy", 1);
app.use(createSecurityHeadersMiddleware(cfg));
app.use(
  cors({
    origin: cfg.corsOrigin
      ? cfg.corsOrigin.split(",").map((s) => s.trim())
      : cfg.isProd
        ? false
        : ["http://localhost:5173", "http://127.0.0.1:5173"],
    credentials: true,
  })
);
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());
app.use(createAuthMiddleware(cfg));
app.use(createCsrfMiddleware(cfg));

/** Public liveness — no dependency checks (use /api/v1/admin/health for deep checks). */
app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "open-a11y-api",
    version: "0.5.0",
    auth: cfg.allowDevOpenAuth ? "dev-open" : "session",
    csrf: true,
    sales: true,
    plesk: true,
    monitoring: true,
    remediation: true,
    hardening: true,
  });
});

app.get("/ready", async (_req, res) => {
  // Lightweight readiness: process up. Deep checks are admin-gated.
  res.json({ ready: true });
});

app.get("/", (_req, res) => {
  res.type("html").send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><title>OpenA11y API</title></head>
<body style="font-family:system-ui;max-width:40rem;margin:2rem auto;padding:0 1rem;line-height:1.5">
  <h1>OpenA11y Enterprise API</h1>
  <p>Queued scans, invitation auth, SSRF-gated targets, rate limits, audit log.</p>
  <ul>
    <li><a href="/health">GET /health</a></li>
    <li>POST /api/v1/auth/login</li>
    <li>POST /api/v1/scans</li>
    <li>GET /api/v1/admin/health (Super Admin)</li>
  </ul>
</body></html>`);
});

const loginLimiter = createRateLimiter({
  name: "auth-login",
  limit: cfg.rateLimitLogin,
  windowMs: 15 * 60_000,
  keyFn: (req) => `login:${req.ip ?? "unknown"}`,
});
/** Submit-only: progress GET/SSE must not share the create budget (poll spam was causing 429). */
const scanSubmitLimiter = createRateLimiter({
  name: "scan-submit",
  limit: cfg.rateLimitScan,
  windowMs: 60 * 60_000,
  methods: ["POST"],
});

app.use("/api/v1/auth/login", loginLimiter);
app.use("/api/v1/auth", authRoutes(cfg));
app.use("/api/v1/scans", scanSubmitLimiter, scanRoutes(cfg));
app.use("/api/v1/sr-preview", scanSubmitLimiter, srPreviewRoutes(cfg));
app.use("/api/v1/sales", scanSubmitLimiter, salesRoutes(cfg));
app.use("/api/v1/plesk", pleskRoutes(cfg));
app.use("/api/v1/markets", marketRoutes(cfg));
app.use("/api/v1/monitoring", monitoringRoutes(cfg));
app.use("/api/v1/remediation", remediationRoutes(cfg));
app.use("/api/v1/admin", adminRoutes(cfg));

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  log("error", "unhandled_error", {
    error: err instanceof Error ? err.message : String(err),
  });
  res.status(500).json({ error: "Internal server error" });
});

const server = app.listen(cfg.port, () => {
  log("info", "api_listen", { port: cfg.port, env: cfg.nodeEnv });
  if (cfg.allowDevOpenAuth) {
    log("warn", "dev_open_auth_enabled", { note: "never use in production" });
  }
});

async function shutdown() {
  server.close();
  await closeQueue().catch(() => {});
  await closePleskQueue().catch(() => {});
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
