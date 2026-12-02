# Recurring monitoring & remediation

Operational accessibility monitoring for hosted sites. **Heuristic developer signals — not legal conformance claims.** The platform **never modifies client websites** automatically.

## Schedules

Frequencies: `DAILY`, `WEEKLY`, `BIWEEKLY`, `MONTHLY`, `QUARTERLY`, `CUSTOM`, plus `MANUAL`.

Per-site `WebsiteMonitoringConfig`:

| Field | Purpose |
|-------|---------|
| `maxPages` | Scan budget per run |
| `dailyScanBudget` | Cap scheduled enqueues per calendar day |
| `randomizedOffsetMinutes` | Spread load when computing `nextScanAt` |
| `crawlSite` | Pass-through to `runScan` options |

BullMQ queue: **`scheduled-monitoring`** (`MONITORING_QUEUE_NAME`). A repeatable **scheduler tick** (`SCHEDULER_TICK_MS`, default 5m) enqueues due sites (max `MONITORING_MAX_SITES_PER_TICK`) and due Plesk `syncSchedule` servers. Crawl concurrency remains `WORKER_CONCURRENCY`.

## Comparisons

After each completed scan with a website id, the worker:

1. Upserts `AccessibilityFinding` rows keyed by stable **fingerprint** (`pageUrl|criterion|rule|selector`, aligned with scanner dedupe).
2. Compares to the most recent prior completed scan (`compareScanReports` in `@global-wcag/shared`).
3. Persists `ScanComparison` (new / resolved / persistent / severity / pages / score delta).
4. Flags **methodology drift** when scope fields differ (`maxPages`, crawl flags, standard, `scoreVersion`, preset). Drift means deltas must **not** be treated as silent regressions.
5. Auto-verifies findings in `PENDING_VERIFICATION` / `REMEDIATION_IN_PROGRESS` when the fingerprint is absent.

API: `GET /api/v1/monitoring/comparisons/:scanJobId`, also embedded on `GET /api/v1/scans/:jobId` as `comparison`.

## Remediation workflow

Statuses: Open → In review → Assigned → Remediation in progress → Pending verification → Resolved; plus Accepted exception / False positive (**documented reason required**).

Supports assignment, comments, remediation notes, due dates, evidence refs JSON, status history, verification scan button (`POST /api/v1/remediation/findings/:id/verify-scan`).

RBAC: Dev Team + Super Admin manage; Sales/Read-Only may read (limited).

## Portfolio

`GET /api/v1/monitoring/portfolio` — live counts (monitored, due, open findings, pending verification, sites with new findings, methodology-drift comparisons). Read-only; does **not** merge domains.

`POST /api/v1/monitoring/consolidate-domains` — merge duplicate `Website` rows that share a **canonical domain** (lowercase host, `www.` stripped, `https` origin, no path). Requires `monitoring:manage` (CSRF-covered). The Monitoring UI calls this once on load when the user can manage.

`GET /api/v1/monitoring/websites/:id` — monitoring config, recent comparisons, and **scan history** for that domain.

`POST /api/v1/monitoring/websites/:id/run-now` — queue one manual scan. **Idempotent per domain:** if a `QUEUED` or `ACTIVE` job already exists for that website, responds `409` with `{ jobId, status }` instead of creating another. Portfolio `topAttention` rows include `inFlightScan: { id, status } | null` so the UI can show Queued / Scanning… and hide Run now. The scheduled-monitoring tick also skips sites that already have an in-flight job.

`POST /api/v1/monitoring/websites/:id/scan-jobs/:jobId/cancel` — cancel a **QUEUED** job (`CANCELLED` + best-effort BullMQ remove). **ACTIVE** (and terminal) jobs return `409`; mid-crawl cancel is not supported. After cancel, Run now is available again.

### Domain identity

New scans (Home / API / Sales) call `findOrCreateWebsiteForUrl`: rescans attach to the existing Website and update score/status rather than creating another attention row. Sales still creates a new prospect/opportunity; QUICK vs INTERNAL_DEEP presets are unchanged.

## Enable a site

1. Ensure the website exists (inventory sync or prior scan).
2. `PUT /api/v1/monitoring/websites/:id` with `{ enabled: true, frequency: "WEEKLY", maxPages: 15 }` or use **Monitoring** UI.
3. Wait for tick / **Run now**, or complete any scan to create findings + baseline.
4. From Monitoring **Attention** (or Hosted sites), open **Findings** → update status → **Queue verification scan** after fix (human fixes the site; OpenA11y only re-scans).

## Env

See `.env.example`: `MONITORING_QUEUE_NAME`, `MONITORING_MAX_SITES_PER_TICK`, `SCHEDULER_TICK_MS`, `PLESK_SYNC_STALE_HOURS`.
