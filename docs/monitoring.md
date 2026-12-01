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

`GET /api/v1/monitoring/portfolio` — live counts (monitored, due, open findings, pending verification, sites with new findings, methodology-drift comparisons).

## Enable a site

1. Ensure the website exists (inventory sync or prior scan).
2. `PUT /api/v1/monitoring/websites/:id` with `{ enabled: true, frequency: "WEEKLY", maxPages: 15 }` or use **Monitoring** UI.
3. Wait for tick / **Run now**, or complete any scan to create findings + baseline.
4. Open **Remediation** → update status → **Queue verification scan** after fix (human fixes the site; OpenA11y only re-scans).

## Env

See `.env.example`: `MONITORING_QUEUE_NAME`, `MONITORING_MAX_SITES_PER_TICK`, `SCHEDULER_TICK_MS`, `PLESK_SYNC_STALE_HOURS`.
