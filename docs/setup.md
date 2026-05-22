# OpenA11y Crawler — setup

**Contributors:** add custom heuristics via [extending-checks.md](extending-checks.md) (`scanner/src/checks/plugins/`).

This repository is a **monorepo** with three packages:

| Path | Role |
|------|------|
| `shared/` | WCAG 2.2 rule registry and shared TypeScript types |
| `scanner/` | Playwright web crawler + axe-core scanning API |
| `dashboard/` | React UI to run crawls and review reports |

## Prerequisites

- Node.js 20+
- Playwright Chromium: `npm run setup` (from repo root)

## Install

```bash
git clone https://github.com/your-org/open-a11y-crawler.git
cd open-a11y-crawler
npm install
npm run setup
npm run build
```

## Run locally

From the repo root (starts API + dashboard):

```bash
npm run dev
```

Or separately:

```bash
# Scanner API (default http://localhost:8787)
set SCANNER_API_KEY=your-long-random-secret   # optional; clients send X-GWCAG-Key
npm run scanner:dev

# Dashboard (default http://localhost:5173)
set VITE_SCANNER_URL=http://localhost:8787
set VITE_SCANNER_KEY=your-long-random-secret
npm run dashboard:dev
```

## Scanner API

Health check: `GET http://localhost:8787/health`

**Single URL:** `POST /api/v1/scan` with JSON `{ "url": "https://example.com" }`

**Site crawl (default):** same endpoint with `crawlSite: true` (default). The crawler:

- Reads `robots.txt` and sitemaps (`/sitemap.xml`, `/sitemap_index.xml`, `/wp-sitemap.xml`, …)
- Keeps **same-origin** HTML URLs; skips admin paths, feeds, asset URLs, and noisy query strings
- **Samples** duplicate-heavy patterns (products, events, blog posts) — tune with `crawlSamplePerDuplicatePattern` (1–20)
- Optional `followInPageLinks: true` to enqueue links found while scanning
- Set `crawlSite: false` for one page only

**Live progress:** `POST /api/v1/scan/stream` — NDJSON lines: `progress`, `heartbeat`, then `complete` with the full report.

**WAF / Cloudflare:** pass `userAgent`, `extraHeaders`, `navigationWaitUntil`, `navigationTimeoutMs` in the JSON body. Default UA: `SCAN_DEFAULT_USER_AGENT`.

**Plesk staging domains:** `pleskInterstitialBypass` (default true) dismisses the technical-domain interstitial.

Auto-fix hints (not applied automatically): `POST /api/v1/scan/autofix-hints` with `{ "issues": [...] }`.

## Important limitations

Automated checks **assist** WCAG evaluation; they do not prove full conformance. See [methodology.md](methodology.md).
