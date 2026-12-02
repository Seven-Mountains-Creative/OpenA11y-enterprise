# Scoring

Function: `complianceScore()` / `findingsHealthScore()` in `shared/src/scoring.ts` (see also `findingsHealthBreakdown()`).

- SCORE_VERSION **5**: severity-weighted automated health (0–100) from **A/AA** axe/custom fail/warning rows
- Excludes obsolete criterion `4.1.1`, governance `manual_template` rows, **consent-management / cookie-banner CMP nodes** (vendor + first-party Accept/Reject privacy dialogs), and **AAA-only** automated rows (e.g. `color-contrast-enhanced` / 1.4.6) from the primary number — those AAA hits can still appear in barriers/Proof
- **Passes never inflate the score** — the number starts from findings only (clean automated sample → **94**, never 100)
- Critical / serious weigh more than moderate / minor; repeats of the same rule family get diminishing penalties and a per-rule cap so large crawls of one template (e.g. contrast) cannot alone floor the score
- **Severity ceilings:** any critical finding caps the score at **58**; otherwise any serious finding caps at **80**
- **High-severity density:** each additional distinct critical/serious rule family after the first adds a surcharge; sales briefs expose `highSeverityDensity` + `scoreHonestyNote`
- `needs_review` stubs do **not** crush the score
- Older artifacts with `scoreVersion < SCORE_VERSION` are recomputed via `findingsHealthScore` when building sales briefs
- Versioned via `SCORE_VERSION` (bump when weights change)
- Stored on `ReportArtifact.score` / `scoreVersion`

## Why the W3C “bad” demo can look healthier than a messy client crawl

`https://www.w3.org/WAI/demos/bad/before/home.html` is intentionally inaccessible for **people**, but most of its famous failures are **not** reliable axe/custom fails on that static page. A typical OpenA11y sample finds roughly:

1. axe `meta-refresh` (critical)
2. custom `custom-meta-refresh` (moderate) for the same refresh pattern

Under SCORE_VERSION **4** that was `100 − 14 − 4 = **82**`. Under **5**, critical presence applies the **58** ceiling so the health number cannot look “good” while a critical automated finding remains.

Real client sites often fail **many distinct** A/AA rule families across many URLs (contrast + names + labels + landmarks + …), so their findings-based score drops further — that is expected, not proof the demo is “more accessible.”

**Not** a legal conformance score. Monitoring compares score deltas and flags methodology drift when scan scope changes. Automated tools cannot certify WCAG conformance; human/AT review is still required for most success criteria.
