# WCAG coverage (honest)

Registry source: `shared/src/wcag22-raw.json` (87 WCAG 2.2 criteria rows) + `wcag-registry.ts`.

## What automation covers

- A **subset** of criteria via axe-core tags and custom heuristics
- Many criteria remain **assisted** or **manual** (`automationLevel` on registry rows)
- Manual AA guide exists in the dashboard for human review

## What this is not

- Not a full WCAG conformance audit by itself
- Not legal advice or a certification
- Scores and monitoring deltas are **operational heuristics**

Operators must still perform manual/AT verification for claims. See [methodology.md](methodology.md).
