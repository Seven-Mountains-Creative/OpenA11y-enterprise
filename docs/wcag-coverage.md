# WCAG coverage (honest)

Registry: `shared/src/wcag22-raw.json` → `WCAG22_RULES` (**87** rows = full WCAG **2.2** success criteria, which includes every 2.0/2.1 SC plus 2.2 additions). Removed normative SC **4.1.1** remains listed as `level: removed` and is excluded from scoring/coverage percentages.

## What “cover all of WCAG” means in this product

| Promise | Reality |
| --- | --- |
| Every SC appears in scan output | Yes — `criterionResults` is initialized for every non-removed SC with an explicit `evaluationKind` + `evaluationReason`. |
| Full automated conformance | **No.** Most SCs are `manual` or `assisted`. Silence is never a pass. |
| Sales health score = conformance | **No.** SCORE_VERSION 5 is severity-weighted **A/AA** automated health (critical/serious weigh more and can cap the number; cookie/consent CMP banners and AAA-only axe rows excluded from the number). |

### Evaluation kinds (per SC)

| Kind | Meaning |
| --- | --- |
| `confirmed_violation` | Automated/heuristic **fail** on sampled pages |
| `potential_issue` | Automated/heuristic **warning** — needs human confirmation |
| `automated_pass` | Automatic rule set found **no** fail/warning on this sample (narrow) |
| `manual_review_required` | Not reliably automatable; human/AT evidence required |
| `not_tested` | Assisted/partial automation; no conclusive pass/fail this run |
| `not_applicable` | Reserved when page content clearly out of scope (rare today) |
| `unable_to_evaluate` | Tool could not gather enough evidence |

## Registry automation posture (counts)

From `summarizeAutomationPosture()` / `wcag22-raw.json` (non-removed):

| Posture | Count (current registry) | Examples |
| --- | --- | --- |
| **automatic** | **6** | 1.4.3, 1.4.6, 1.4.11, 2.4.2, 2.5.3, 3.1.1 |
| **assisted** | **49** | 1.3.4/1.3.5 orientation & input purpose, landmarks, forms, reflow (1.4.10), text spacing (1.4.12), 2.5.4 motion, 4.1.2, … |
| **manual** | **31** | Captions quality (1.2.x), reading level (3.1.5), 1.4.8 visual presentation, many AAA |
| **removed** | **1** | 4.1.1 |

WCAG **2.1** A/AA-focused matrix (engines + SR notes): [wcag21-coverage.md](wcag21-coverage.md).

On a clean sample with no findings, expect roughly **7%** automated signal (`automated_pass` for automatic SCs) and the rest still `not_tested` / `manual_review_required`. Derive live counts via `summarizeAutomationPosture()`.

## What the scanner actually runs

1. **Pre-scan consent dismiss** — clicks **Accept / Allow** on Cookiebot, OneTrust, Quantcast, TrustArc, Osano, Didomi, Complianz, and common first-party “Accept all” dialogs (including same-origin iframes), then waits for chrome to clear before axe/custom/Proof screenshots
2. **axe-core** — WCAG 2.x A/AA tags; when scope is `A+AA+AAA` also `wcag2aaa` / `wcag21aaa` / `wcag22aaa` (sales defaults to AAA scope on the quick 5-page path)
3. **Custom DOM / Playwright heuristics** (builtin modules) — document-meta, landmarks-headings, images-media, frames-embeds (**explicit cross-origin “untested third-party embed”** + same-origin frame lang/title), links-controls, forms-inputs, fieldsets, tables-lists, time-motion-media, robust-dom, svg-inline, aria-live-hidden, keyboard-access, **keyboard-smoke** (Tab focus movement), **media-preferences** (reduced-motion / forced-colors), **documents-pdf** (same-origin PDF inventory → manual/PDF tool)
4. **Reflow** — narrow viewport overflow hint (1.4.10)
5. **Contrast triage** — suppress known sticky/gradient false positives when painted pixels re-check AA
6. **Consent / cookie CMP exclusion** — vendor + first-party privacy/cookie dialog nodes (plus 1×1 helper iframes) are omitted from automated results and do not count toward the sales health score or primary barriers / Proof
7. **Coverage matrix** — every SC gets a status/reason even when no issue row exists

Cross-origin iframes are **never** silently skipped — they become `needs_review` third-party embed findings. Optional paid / AT tools are **not** wired; silence is never treated as a conformance pass.

Internal thorough runs: preset `INTERNAL_DEEP` — [internal-deep-audit.md](internal-deep-audit.md).

## Sales / executive reporting

- Snapshot shows **severity-weighted** findings score (SCORE_VERSION 5, A/AA) + crawl sample honesty (`coverageNote`); see [scoring.md](scoring.md)
- Talking points **dedupe by WCAG criterion**; cookie/consent CMP banners are out of scope for score/Proof; AAA automated hits may still appear as barriers
- Coverage matrix (`coverageMatrix`) must travel with the brief; do not imply we tested every SC

## Poconos / crawl notes

- **Sales portal default** is `QUICK` — **5 pages max** (home + high-value pages); light sitemap discovery (≤6 docs) and shorter settle
- Explicit `COMPREHENSIVE` (150) / `INTERNAL_DEEP` (350) / Home crawler; hard cap **500** (`SCAN_MAX_PAGES_HARD_CAP`); only `INTERNAL_DEEP` adds in-page link follow + axe best-practice + `deepAuditPacks` (IBM + Lighthouse + Alfa + HTMLCS + a11y-tree, interaction, PDF, spacing, mobile, coverage gaps, …) by default — see [oss-engines.md](oss-engines.md)
- Sales demo is not a full-site audit; use `preset: "INTERNAL_DEEP"` (Dev/Admin) or `COMPREHENSIVE` / Home `maxPages` for deep crawls


## How to verify

1. Run unit tests: `node --import tsx --test shared/src/scoring.test.ts shared/src/sales-brief.test.ts shared/src/wcag-coverage.test.ts`
2. Rescan a prospect (Sales → Rescan). Confirm theater → brief score ≠ ~43 solely from needs_review, barriers are unique by SC, coverage note mentions sampling.
3. Inspect `report.criterionResults.length` ≈ 86 (all non-removed SCs) and that each row has `evaluationKind` + `evaluationReason`.

See also [methodology.md](methodology.md).
