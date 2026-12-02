# Open-source accessibility engines

Engines integrated into the scanner for **INTERNAL_DEEP** (`deepAuditPacks: true`). Sales **QUICK** stays lean (axe-core + builtin WAVE-class heuristics only; **maxPages = 5**).

## Integrated

| Engine | npm package(s) | License | Finding prefix | How it runs |
|--------|----------------|---------|----------------|-------------|
| **axe-core** | `@axe-core/playwright` | MPL-2.0 | (axe rule ids / `axeRuleId`) | Every preset — Playwright `AxeBuilder` |
| **IBM Equal Access** | `accessibility-checker` | Apache-2.0 | `ibm-*` | INTERNAL_DEEP — live Playwright page |
| **Lighthouse a11y** | `lighthouse` + `puppeteer-core` | Apache-2.0 | `lighthouse-*` | INTERNAL_DEEP — CDP snapshot on existing Chromium |
| **Siteimprove Alfa** | `@siteimprove/alfa-playwright`, `@siteimprove/alfa-test-utils` | MIT | `alfa-r*` | INTERNAL_DEEP — scrapes live document via Playwright handle (ACT rules, AA filter) |
| **HTML_CodeSniffer** | `html_codesniffer` | BSD-3-Clause | `htmlcs-*` | INTERNAL_DEEP — injects `build/HTMLCS.js` into the page (same engine pa11y uses) |

Supporting INTERNAL_DEEP packs (not separate npm engines):

| Pack | Finding prefix | Notes |
|------|----------------|-------|
| Playwright a11y tree | `a11y-tree-*` | `page.ariaSnapshot()` YAML — unnamed interactive roles, empty heading names |
| WCAG 2.1 gap heuristics | `custom-input-purpose-*`, `custom-orientation-*`, `custom-character-key-*`, `custom-label-in-name-*`, `custom-hover-*`, `custom-status-*`, `custom-motion-*`, `custom-pointer-gesture-*` | 1.3.4/1.3.5/1.4.13/2.1.4/2.5.1/2.5.3/2.5.4/4.1.3 gap detectors — see [wcag21-coverage.md](wcag21-coverage.md) |
| Skip-link activation | `skip-link-activation-*` | Keyboard Enter on skip link; verifies focus/hash move |

Findings merge through `dedupeFindings` / `crossEngineDedupe` (normalize engine prefixes; loose WCAG SC + selector when SC ≠ `4.1.2`).

## Skipped (with reason)

| Candidate | Why not integrated |
|-----------|--------------------|
| **QualWeb** (`@qualweb/core`, `@qualweb/act-rules`, `@qualweb/playwright-driver`) | Spins its own Playwright/Puppeteer driver and re-navigates URLs (puppeteer-cluster). Conflicts with our post-consent live page session and doubles crawl cost per page. Prefer Alfa ACT on the existing document. |
| **pa11y** CLI | Wrapper around HTML_CodeSniffer + axe — we already run both engines natively. |
| **Level Access Continuum** | Core Continuum rules are proprietary; no maintained OSS npm runner suitable for Playwright page reuse. |
| **Kayle** | Meta-runner over axe/HTMLCS forks; adds another abstraction without new ACT coverage beyond what we already inject. |

## Page budgets (city / org sites)

| Preset | `maxPages` | Sitemap docs (API) | Deep engines |
|--------|------------|--------------------|--------------|
| `QUICK` | **5** | 6 | No |
| `COMPREHENSIVE` | 150 | default budget | No (unless `deepAuditPacks`) |
| `INTERNAL_DEEP` | **350** | 160 | Yes — all rows above |
| Hard cap | **500** (`SCAN_MAX_PAGES_HARD_CAP`) | up to 200 in discovery | — |

Discovery scales with `sitemapDiscoveryBudget(maxPages)` — for `maxPages > 150`, up to 8000 URL candidates / 200 sitemap documents. Concurrency remains polite (sequential page audits in the scan runner).

## How to run

```http
POST /api/v1/sales/scans
{
  "url": "https://city.example/",
  "preset": "INTERNAL_DEEP",
  "acknowledgement": true
}
```

Local / scanner bridge equivalent:

```json
{
  "url": "https://city.example/",
  "crawlSite": true,
  "maxPages": 350,
  "followInPageLinks": true,
  "maxSitemapDocuments": 160,
  "axeIncludeBestPractice": true,
  "deepAuditPacks": true
}
```

Install (workspace root):

```bash
npm install
npx playwright install chromium
npm run build -w scanner
npm test -w scanner
```

## Repos

- [dequelabs/axe-core](https://github.com/dequelabs/axe-core)
- [IBMa/equal-access](https://github.com/IBMa/equal-access) (`accessibility-checker`)
- [GoogleChrome/lighthouse](https://github.com/GoogleChrome/lighthouse)
- [Siteimprove/alfa](https://github.com/Siteimprove/alfa) + [alfa-integrations](https://github.com/Siteimprove/alfa-integrations)
- [squizlabs/HTML_CodeSniffer](https://github.com/squizlabs/HTML_CodeSniffer)
- QualWeb (evaluated, not shipped): [qualweb/qualweb](https://github.com/qualweb/qualweb)
