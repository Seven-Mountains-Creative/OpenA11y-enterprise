# Accessibility check modules

| Folder / file | Who edits it | Purpose |
|---------------|--------------|---------|
| `builtin/index.ts` | Core maintainers | Shipped heuristics |
| `plugins/*.check.ts` | Anyone | Drop-in community checks |
| `plugins/index.ts` | You or `npm run sync-plugins` | Plugin import list |
| `registry.ts` | Rarely | Runs all enabled modules |
| `types.ts` | Rarely | `CustomFinding`, `defineCheck()` |

Shipped builtins: `document-meta`, `landmarks-headings`, `images-media`, `frames-embeds` (incl. explicit cross-origin “untested third-party embed”), `links-controls`, `forms-inputs`, `fieldsets`, `tables-lists`, `time-motion-media`, `robust-dom`, `svg-inline`, `aria-live-hidden`, `keyboard-access`, `keyboard-smoke`, `media-preferences`, `documents-pdf`, plus WAVE-class modules `accessible-names`, `link-purpose`, `skip-and-anchors`, `structure-landmarks`, `forms-extra`, `aria-references`, `images-extra`, `tables-extra`, `interaction-extras`.

Scan pipeline also: **consent Accept dismiss** → axe-core (A/AA + AAA when scoped; `best-practice` on `INTERNAL_DEEP`) → contrast triage → reflow → CMP exclusion.

`INTERNAL_DEEP` also sets `deepAuditPacks` → IBM Equal Access + Lighthouse a11y + Siteimprove Alfa ACT + HTML_CodeSniffer + a11y-tree / skip-link activation, interaction states/re-scan, PDF bytes, contrast-over-images (≤20), media-deep, text-spacing/zoom, target-size, live regions, form-error ID, reading-order, mobile 375 pack, coverage gaps. Keep off sales `QUICK`. Details: [docs/internal-deep-audit.md](../../../docs/internal-deep-audit.md), [docs/oss-engines.md](../../../docs/oss-engines.md).

**Add a check:** see [docs/extending-checks.md](../../../docs/extending-checks.md).
