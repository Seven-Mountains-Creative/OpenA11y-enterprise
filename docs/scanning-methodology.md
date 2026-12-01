# Scanning methodology (engine)

Preserved crawler path: Playwright Chromium + axe-core + builtin/plugin heuristics (`scanner`).

## Pipeline

1. SSRF-safe URL validation (optional redirect follow)
2. Optional site crawl (sitemap/robots, sampling, maxPages)
3. Multi-viewport + reflow
4. axe + registered checks; contrast FP triage
5. Cross-viewport issue dedupe
6. `ScanReport` JSON with disclaimer

## Enterprise queue mode

API enqueues `ScanJob` → BullMQ → worker launches browser with concurrency `WORKER_CONCURRENCY`.

See also [methodology.md](methodology.md) for WCAG governance expectations.
