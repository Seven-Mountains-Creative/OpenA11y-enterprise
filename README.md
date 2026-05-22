# OpenA11y Crawler

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](package.json)

Open-source **accessibility web crawler**: discover pages on a site, run **axe-core** and extensible heuristics in real browsers, and review findings in a local dashboard.

Automated checks assist WCAG 2.2 evaluation; they do not prove legal conformance. See [docs/methodology.md](docs/methodology.md).

## Quick start

**Requirements:** Node.js 20+

```bash
git clone https://github.com/your-org/open-a11y-crawler.git
cd open-a11y-crawler
npm install
npm run setup          # Playwright Chromium (once)
cp .env.example .env   # optional
npm run build
npm run dev
```

- **Dashboard:** http://localhost:5173
- **Crawler API:** http://localhost:8787

Optional API key:

```bash
set SCANNER_API_KEY=your-long-random-secret
set VITE_SCANNER_KEY=your-long-random-secret
npm run dev
```

Details: [docs/setup.md](docs/setup.md).

## What it does

1. **Crawl** — sitemap + robots.txt discovery (same-origin), optional in-page link following
2. **Scan** — each page at multiple viewports with axe + custom check modules
3. **Report** — JSON/CSV export, heuristic score, per-criterion breakdown

## Repository layout

| Path | Purpose |
|------|---------|
| `scanner/` | Crawler + scan API (**add checks in `src/checks/plugins/`**) |
| `dashboard/` | Web UI (GSAP + Framer Motion, [Aceternity UI](https://ui.aceternity.com/components)-inspired effects) |
| `shared/` | WCAG registry and types |
| `docs/` | Setup, methodology, [extending checks](docs/extending-checks.md) |

## Add a check

1. Copy `scanner/src/checks/plugins/example.check.ts` → `my-check.check.ts`
2. `npm run sync-plugins`
3. `npm run build -w scanner`

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md)

## License

[MIT](LICENSE)
