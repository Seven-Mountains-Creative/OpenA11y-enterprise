# OpenA11y Crawler

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](package.json)

Open-source **accessibility web crawler**: discover pages on a site, run **axe-core** and extensible heuristics in real browsers, and review findings in a local dashboard.

Automated checks assist WCAG 2.2 evaluation; they do not prove legal conformance. See [docs/methodology.md](docs/methodology.md).

## Quick start

**Requirements:** Node.js 20+ (Docker recommended for enterprise mode)

```bash
git clone https://github.com/your-org/open-a11y-crawler.git
cd open-a11y-crawler
npm install
npm run setup          # Playwright Chromium (once)
cp .env.example .env
npm run build
```

**Enterprise foundation** (API + worker + Postgres/Redis):

```bash
npm run docker:up
npm run db:migrate && npm run db:seed
npm run dev:enterprise
```

**Legacy sync mode** (no queue/DB): `npm run dev`

- **Dashboard:** http://localhost:5173
- **API:** http://localhost:8787

Details: [docs/setup.md](docs/setup.md) · [docs/development.md](docs/development.md) · [docs/internal-deep-audit.md](docs/internal-deep-audit.md) · [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## What it does

1. **Crawl** — sitemap + robots.txt discovery (same-origin), optional in-page link following
2. **Scan** — each page at multiple viewports with axe + custom check modules
3. **Report** — JSON/CSV export, heuristic score, per-criterion breakdown

## Repository layout

| Path | Purpose |
|------|---------|
| `scanner/` | Crawl/scan engine + SSRF (**add checks in `src/checks/plugins/`**) |
| `api/` | Invitation auth, RBAC, job enqueue, SSE |
| `worker/` | BullMQ worker → `runScan` |
| `database/` | Prisma / PostgreSQL |
| `dashboard/` | Web UI (GSAP + Framer Motion) |
| `shared/` | WCAG registry, roles, scoring, types |
| `docs/` | Setup, development, methodology, [extending checks](docs/extending-checks.md) |

## Add a check

1. Copy `scanner/src/checks/plugins/example.check.ts` → `my-check.check.ts`
2. `npm run sync-plugins`
3. `npm run build -w scanner`

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md)

## License

[MIT](LICENSE)
