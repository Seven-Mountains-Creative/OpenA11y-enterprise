# Internal deep accessibility audit

Automated deep scanner for **sites under test** (prospect / customer sites). Sales keeps a fast demo path; internal work uses an explicit deeper preset that turns on every practical automation pack we ship.

## How to run

| Path | Preset | Pages | Who |
|------|--------|-------|-----|
| **Sales portal / default API** | `QUICK` (default) | **5** | Sales reps — home + high-value pages |
| Heavier sales/API crawl | `COMPREHENSIVE` | up to **150** | Explicit API choice — still not the internal suite |
| **Internal deep** | `INTERNAL_DEEP` | up to **350** + in-page links | Development Team / Admin only |
| Home scanner | UI `maxPages` | up to hard cap | Independent of sales defaults |

```http
POST /api/v1/sales/scans
{ "url": "https://prospect.example/", "preset": "INTERNAL_DEEP", "acknowledgement": true }
```

Omit `preset` (or send `QUICK`) for the sales 5-page demo. **Never** treat `INTERNAL_DEEP` / `COMPREHENSIVE` as the sales default — `SALES_DEFAULT_PRESET` stays `QUICK`.

### Local / worker equivalent

Pass the same scan options that `api` maps from `INTERNAL_DEEP`:

- `followInPageLinks: true`
- `axeIncludeBestPractice: true`
- `deepAuditPacks: true`
- higher `maxPages` / sitemap / settle budgets

Example body field: `"deepAuditPacks": true` on the scanner bridge / Home crawl when you want the heavy packs without the sales preset name.

## What INTERNAL_DEEP automates

### Baseline pipeline (every crawl, including QUICK)

1. SSRF-safe navigation + optional sitemap crawl / sampling  
2. **Consent Accept dismiss**, then settle — engines run **post-consent**  
3. Multi-viewport (desktop / tablet / mobile) + **reflow @ 320px**  
4. **axe-core** WCAG 2.x tags (AAA when scoped)  
5. Contrast false-positive triage; CMP / cookie-banner nodes excluded from score  
6. Full builtin heuristic suite (WAVE-class modules included)

### Deep-only switches

| Switch | Effect |
|--------|--------|
| `followInPageLinks` | Enqueue same-origin in-page links |
| Richer sitemap + longer settle | Broader crawl, fewer SPA races |
| `axeIncludeBestPractice` | axe `best-practice` tag set |
| **`deepAuditPacks`** | Multi-engine + interaction / PDF / contrast / spacing / mobile / coverage packs |

### INTERNAL_DEEP packs (`deepAuditPacks`)

These run **once per audited page** (first viewport) and merge into the same finding list as axe + custom. Cross-engine rows dedupe by normalized rule id + selector where possible.

| Pack | What it automates | Example rule IDs |
|------|-------------------|------------------|
| **IBM Equal Access** | Second rule engine on the live Playwright page | `ibm-*` |
| **Lighthouse accessibility** | Third engine: CDP / chrome-launcher Lighthouse a11y category | `lighthouse-*`, `lighthouse-a11y-score` |
| **Siteimprove Alfa** | ACT rules (AA filter) on the live document | `alfa-r*` |
| **HTML_CodeSniffer** | WCAG2AA sniffs injected into the page (pa11y engine) | `htmlcs-*` |
| **A11y tree** | Playwright `ariaSnapshot()` / AX tree — unnamed controls / empty headings | `a11y-tree-*` |
| **WCAG 2.1 gap pack** | Input purpose (1.3.5), orientation lock (1.3.4), character-key shortcuts (2.1.4), label-in-name (2.5.3), hover/focus content (1.4.13), status chrome (4.1.3), motion actuation (2.5.4), pointer gestures (2.5.1) | `custom-input-purpose-*`, `custom-orientation-*`, `custom-character-key-*`, `custom-label-in-name-*`, `custom-hover-*`, `custom-status-*`, `custom-motion-*`, `custom-pointer-gesture-*` |

Dashboard **Screen reader preview** (`/sr-preview`) reuses scan `accessibilityTreePreview` evidence or runs a light one-URL Playwright snapshot — see [sr-preview.md](sr-preview.md). It is not NVDA/VoiceOver; real AT remains recommended.

| **Skip-link activation** | Keyboard Enter on skip link; verify focus/hash move | `skip-link-activation-*` |
| **Media deep** | Video tracks, audio transcript heuristic, autoplay, third-party players | `custom-media-*` |
| **PDF automation** | Same-origin PDF bytes: encrypted / untagged / text-layer / PDF/UA-ish | `custom-pdf-*` |
| **Live regions / status** | Empty `aria-live`, `role=alert` misuse, unnamed progressbars | `custom-aria-live-empty`, `custom-role-alert-misuse`, `custom-progressbar-missing-name` |
| **Form error identification** | Required fields without error-association hooks; safe empty-submit probe | `custom-required-no-error-association`, `custom-form-submit-no-accessible-errors` |
| **Target size / spacing** | 2.5.8-style &lt;24×24 and adjacent-too-close | `custom-target-size-too-small`, `custom-target-size-too-close` |
| **Reading order** | DOM vs visual top-left for focusable sample | `custom-reading-order-mismatch`, `custom-reading-order-pair` |
| **Visual contrast over images** | ≤20 text samples over images/gradients | `custom-visual-contrast-over-image` |
| **Text-spacing / zoom** | Inject WCAG 1.4.12 CSS + ~150% root font-size; overflow/clip/overlap | `custom-text-spacing-*` |
| **Mobile viewport** | Key axe + target-size at **375×812** then restore | `custom-mobile-axe-*`, `custom-mobile-target-size-*` |
| **Interaction states** | Tabs, carousel next/prev, language switcher, search suggest, sort/filter, **cookie Reject** path | `custom-interaction-tab-*`, `custom-interaction-carousel-*`, `custom-interaction-consent-reject-*`, … |
| **Interaction re-scan** | Open disclosures / menus / dialogs; Escape smoke; re-axe revealed DOM | `custom-interaction-rescan-summary`, `custom-interaction-axe-*` |

### Crawl-level coverage (INTERNAL_DEEP)

After the page budget is exhausted, compare **in-nav / on-page / sitemap** same-origin links against the scanned set. High-value unscanned URLs are:

- Listed on `crawlSummary.unscannedHighValueLinks`
- Surfaced as `custom-coverage-gap-unscanned-links` (`needs_review`)

Keyboard Tab smoke (all presets) also presses **Escape** when a modal is already open. Interaction packs extend that after opening widgets.

### Legacy / honesty modules (all presets)

| Check | Finding behavior |
|-------|------------------|
| **Cross-origin iframes** | Explicit `custom-iframe-cross-origin-untested` (`needs_review`, `thirdParty: true`) |
| **Same-origin iframes** | Missing `lang` / empty `title` / weak structure when frame is evaluable |
| **Keyboard smoke** | Tab stops, focus visibility, modal trap / no-focusables, Escape dismiss |
| **prefers-reduced-motion / forced-colors** | Emulated media heuristics |
| **Same-origin PDF links** | Inventory on every preset; **byte triage** on INTERNAL_DEEP |
| Document / landmarks / forms / tables / links / SVG / ARIA / media | Builtin + WAVE-class modules |

### WAVE-class custom rule families

Mapped to common [WAVE](https://wave.webaim.org/) error/alert categories. Heuristic **alerts** use `issueStatus: needs_review` so SCORE_VERSION 5 does not invent certified fails from uncertain DOM guesses.

| Module | Example rule IDs |
|--------|------------------|
| `accessible-names` | `custom-link-empty-name`, `custom-button-empty-name`, … |
| `link-purpose` | `custom-link-suspicious-text`, `custom-link-same-text-different-urls`, … |
| `skip-and-anchors` | `custom-skip-link-broken`, `custom-same-page-link-broken`, … |
| `structure-landmarks` | `custom-heading-empty`, `custom-main-missing`, … |
| `forms-extra` | `custom-label-empty`, `custom-radio-group-no-fieldset`, … |
| `aria-references` | `custom-aria-reference-broken`, `custom-aria-hidden-on-focusable`, … |
| `images-extra` | `custom-img-alt-suspicious`, `custom-linked-img-alt-missing`, … |
| `tables-extra` | `custom-th-empty`, `custom-table-likely-layout`, … |
| `interaction-extras` | `custom-autofocus`, `custom-mouse-only-handler`, `custom-audio-no-track`, … |

## What stays lean on QUICK

Sales **QUICK** does **not** run IBM Equal Access, Lighthouse a11y, Alfa, HTMLCS, a11y-tree, WCAG 2.1 gap pack, skip-link activation, interaction packs, PDF byte fetch, contrast-over-image, text-spacing, target-size deep pack, live-region deep pack, form-error probe, reading-order, mobile 375 pack, media-deep, or coverage-gap analysis. Those packs are gated behind `INTERNAL_DEEP` → `deepAuditPacks: true`. Engine inventory: [oss-engines.md](oss-engines.md). WCAG 2.1 A/AA matrix: [wcag21-coverage.md](wcag21-coverage.md).

## Iframe limitation

Automation cannot control or axe-scan **cross-origin** iframe documents (browser same-origin policy). We still audit the host page, report each third-party embed origin, and lightly audit **same-origin** nested documents when accessible.

## Process note (not an automation gap)

Legal WCAG **conformance attestation** still needs an organizational process (evidence, exceptions, sign-off). The product goal of INTERNAL_DEEP is to **automate every practical check** in the audit pipeline — engines, interactions, PDFs, media, spacing, mobile, and coverage included.

## SCORE_VERSION 5

Critical/serious A/AA axe/custom fail/warning rows still drive the health number; CMP chrome and AAA-only rows stay out of the primary score; PDF / third-party / many heuristic alert rows use `needs_review` so they surface without pretending uncertain heuristics are certified failures.

See also [scanning-methodology.md](scanning-methodology.md), [wcag-coverage.md](wcag-coverage.md), [scoring.md](scoring.md).
