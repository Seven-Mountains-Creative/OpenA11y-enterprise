# Report generation

Package: `@global-wcag/reporting`

1. Worker completes `runScan` → persists `ReportArtifact.reportJson`
2. `deliverScanReports` builds sanitized HTML → Playwright PDF (executive + technical)
3. Stores under `REPORT_STORAGE=local` at the **monorepo-root** `.data/reports` (or absolute `REPORT_STORAGE_DIR`). Relative dirs are not resolved from `api/`/`worker/` cwd — that previously caused ENOENT on download. Legacy `worker/.data/reports` files are still found and copied into the canonical root. Missing PDFs are regenerated from stored `reportJson` on download.
4. Optional SMTP email of PDFs to the scan requester

Downloads: `GET /api/v1/scans/:id/reports/executive.pdf` / `technical.pdf` (permission `report:read`, audited).

Client-side jsPDF in the dashboard remains a thin developer export and is **not** the enterprise delivery path.
