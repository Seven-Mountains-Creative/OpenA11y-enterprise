# OpenA11y Crawler — setup

**Contributors:** add custom heuristics via [extending-checks.md](extending-checks.md) (`scanner/src/checks/plugins/`).  
**Enterprise local stack:** see [development.md](development.md).

This repository is a **monorepo** with workspaces:

| Path | Role |
|------|------|
| `shared/` | WCAG 2.2 rule registry, roles, scoring, shared types |
| `scanner/` | Playwright crawl/scan **engine** (+ optional legacy sync HTTP) |
| `database/` | Prisma / PostgreSQL |
| `api/` | Invitation auth, RBAC, job enqueue, SSE |
| `worker/` | BullMQ worker calling `runScan` |
| `dashboard/` | React UI |

## Prerequisites

- Node.js 20+
- For enterprise mode: Docker (Postgres + Redis) + Playwright Chromium (`npm run setup`)

## Install

```bash
git clone https://github.com/your-org/open-a11y-crawler.git
cd open-a11y-crawler
npm install
npm run setup
cp .env.example .env
npm run build
```

## Run — enterprise foundation (recommended)

```bash
npm run docker:up          # postgres + redis
npm run db:migrate
npm run db:seed            # needs SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in .env
npm run dev:enterprise     # api + worker + dashboard
```

- **Dashboard:** http://localhost:5173 (proxies `/api` → API)
- **API:** http://localhost:8787  
- Dev open auth: `ALLOW_DEV_OPEN_AUTH=1` (never in production)

Queued scan: `POST /api/v1/scans` → worker → `GET /api/v1/scans/:id/report`.

## Run — legacy sync OSS mode

```bash
npm run dev
```

Starts legacy scanner HTTP + dashboard. Production require `SCANNER_API_KEY` (min 24 chars) unless using the api/worker stack. SSRF applies to scan URLs.

Optional:

```bash
set SCANNER_API_KEY=your-long-random-secret
set VITE_USE_JOB_QUEUE=0
```

## Scanner / API notes

- **SSRF:** localhost, private ranges, link-local, cloud metadata, and credentialed URLs are blocked (`scanner/src/ssrf.ts`).
- **WAF / Cloudflare:** pass `userAgent`, `extraHeaders`, timeouts in the JSON body (same as before).
- **Plesk staging interstitial:** `pleskInterstitialBypass` (not Plesk inventory API — later phase).

## Important limitations

Automated checks **assist** WCAG evaluation; they do not prove full conformance. See [methodology.md](methodology.md).
