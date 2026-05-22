# Architecture overview

```mermaid
flowchart LR
  subgraph ui [Dashboard]
    Vite[Vite React app]
  end
  subgraph api [Scanner]
    Express[Express API]
    Crawl[url-discovery]
    Runner[scan-runner]
    Axe[axe-core via Playwright]
    Registry[check registry]
  end
  subgraph data [Shared]
    Types[types + WCAG registry]
  end
  Vite -->|HTTP JSON / NDJSON| Express
  Express --> Runner
  Runner --> Crawl
  Runner --> Axe
  Runner --> Registry
  Registry --> Types
  Runner --> Types
```

## Crawl + scan pipeline

1. **Discover URLs** — `url-discovery.ts` reads sitemaps/robots, filters junk URLs, optional sampling.
2. **Navigate** each queued URL with Playwright (optional Plesk interstitial bypass, WAF headers).
3. Per **viewport**: axe tagged rules + **registered check modules** (`builtin` + `plugins`).
4. **Reflow** pass at 320px width.
5. Merge issues, dedupe across viewports, map to criterion results from `shared`.

Set `crawlSite: false` to audit a single URL only.

## Extension philosophy

- Drop-in checks under `scanner/src/checks/plugins/*.check.ts`
- `npm run sync-plugins` regenerates the plugin index
- See [extending-checks.md](extending-checks.md)
