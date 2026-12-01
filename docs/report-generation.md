# Report generation

Package: `@global-wcag/reporting`

1. Worker completes `runScan` → persists `ReportArtifact.reportJson`
2. `deliverScanReports` builds sanitized HTML → Playwright PDF (executive + technical)
3. Stores under `REPORT_STORAGE=local` directory (S3 stub exists but is incomplete)
4. Optional SMTP email of PDFs to the scan requester

Downloads: `GET /api/v1/scans/:id/reports/executive.pdf` / `technical.pdf` (permission `report:read`, audited).

Client-side jsPDF in the dashboard remains a thin developer export and is **not** the enterprise delivery path.
