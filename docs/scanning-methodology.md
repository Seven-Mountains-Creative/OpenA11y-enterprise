# Scanning methodology (engine)

Preserved crawler path: Playwright Chromium + axe-core + builtin/plugin heuristics (`scanner`).

## Pipeline

1. SSRF-safe URL validation (optional redirect follow)
2. Optional site crawl (sitemap/robots, sampling, maxPages)
3. Multi-viewport + reflow
4. axe + registered checks; contrast FP triage
5. Cross-viewport issue dedupe
6. `ScanReport` JSON with disclaimer

### Sales vs deep crawl

| Path | Preset / entry | `maxPages` | Notes |
|------|----------------|------------|-------|
| Sales portal / `POST /api/v1/sales/scans` (default) | `QUICK` | **5** | Home + high-value pages; light sitemap (≤6 docs); shorter settle |
| Explicit heavier sales API | `COMPREHENSIVE` | up to **150** | Heavier sample — not the internal suite |
| **Internal deep** (Dev/Admin) | `INTERNAL_DEEP` | up to **350** | In-page links, axe best-practice, longer settle, **deepAuditPacks** (IBM + Lighthouse + Alfa + HTMLCS + a11y-tree, interaction, PDF, spacing, mobile, coverage gaps); see [internal-deep-audit.md](internal-deep-audit.md), [oss-engines.md](oss-engines.md) |
| Home scanner | UI `maxPages` | up to hard cap | Independent of sales demo defaults |

Sitemap discovery budget scales with `maxPages` so small audits do not walk large sitemap indexes first. Sales default must remain `QUICK` (5) — never auto-upgrade to 150.

## Enterprise queue mode

API enqueues `ScanJob` → BullMQ → worker launches browser with concurrency `WORKER_CONCURRENCY`.

See also [methodology.md](methodology.md) for WCAG governance expectations.
