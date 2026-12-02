# Screen reader preview (accessibility tree)

Dashboard tool for inspecting a page’s **accessibility tree** (role · name · value · states). It is a **preview / teaching aid**, not a replacement for NVDA, JAWS, VoiceOver, or Narrator on a normal browser.

## Open it

1. Sign in (or use local open-auth).
2. Open **`/sr-preview`** from **Developer tools → Screen reader preview** when that section is available for your role.
3. From a finished sales result, use **SR preview (a11y tree)** (passes `jobId` + URL) — sales side nav stays on **Scan a website** only.

## Capabilities

| Action | Behavior |
|--------|----------|
| **Load from scan** | `GET /api/v1/scans/:jobId/sr-preview` — reuses `report.accessibilityTreePreview` (CDP AX tree sample stored at end of scans). |
| **Generate preview** | `POST /api/v1/sr-preview` `{ url }` — light Playwright navigation + settle + optional consent dismiss, then Chrome CDP `Accessibility.getFullAXTree` (ignored nodes promote children). Falls back to `ariaSnapshot` / legacy `accessibility.snapshot`. Reuses stored evidence when `scanJobId` is sent and evidence exists. |
| **Force live snapshot** | Same POST with `forceLive: true`. |
| **Tree tab** | Flat or nested list; **Empty name** badge on interactive roles without an accessible name. |
| **Heading / landmark outline** | Structure rotor-style list. |
| **Step through** | Focusable / announced nodes; optional **Speak** via browser Web Speech API. |
| **Read all** | Walks the flattened accessibility tree in document/AX order, skips empty generics and noise roles, and speaks meaningful nodes continuously via Web Speech (highlights the current tree row). **Stop** cancels speech. Approximation of SR reading — **not** NVDA/VoiceOver. Per-node **Speak** on Step through still works when Read all is idle. |

## Permissions

- Load from scan: `report:read` (+ job ownership / `scan:read_all`, same as other report reads).
- Generate live: `scan:create` (SSRF-gated URL + domain rate limit).

## Honest limits

- No Guidepup / NVDA / VoiceOver on the server for this feature.
- Stored evidence is a **connected** CDP sample (up to ~2000 nodes, including ignored bridge nodes so children resolve). Older scans that sliced the flat CDP list may still look sparse until re-scanned.
- Live preview caps around **2000** mapped nodes; the UI notes when truncated.
- Real AT testing remains required for critical user journeys — see dashboard route `/manual-aa` and [internal-deep-audit.md](internal-deep-audit.md) for INTERNAL_DEEP a11y-tree pack findings (`a11y-tree-*`).

## Related

- Scan evidence field: `ScanReport.accessibilityTreePreview`
- INTERNAL_DEEP pack: Playwright `ariaSnapshot()` → `a11y-tree-*` findings
- Methodology: [scanning-methodology.md](scanning-methodology.md)
