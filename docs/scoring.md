# Scoring

Function: `complianceScore()` in `shared/src/scoring.ts`.

- Heuristic 0–100 from `criterionResults` weights (pass/NA/warning/needs_review/fail)
- Excludes obsolete criterion `4.1.1` from the average
- Versioned via `SCORE_VERSION` (bump when weights change)
- Stored on `ReportArtifact.score` / `scoreVersion`

**Not** a legal conformance score. Monitoring compares score deltas and flags methodology drift when scan scope changes.
