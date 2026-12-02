# WCAG 2.1 Level A + AA coverage (honest)

**Standard:** [WCAG 2.1](https://www.w3.org/TR/2025/REC-WCAG21-20250506/) (W3C Recommendation, 2025-05-06).  
OpenA11y **targets** WCAG 2.1 A/AA via multi-engine automation + custom heuristics + screen-reader tree preview. This is **not** a legal conformance certificate.

Registry still ships the full WCAG **2.2** criterion list (`shared/src/wcag22-raw.json`) so 2.2-only SCs remain visible in reports; this document scopes **2.1 A/AA only**.

## Engine inventory

| Engine / pack | When | WCAG tagging | Notes |
|---------------|------|--------------|-------|
| **axe-core** | Every preset (`wcag2a` / `wcag2aa` / `wcag21a` / `wcag21aa`; optional `wcag22*` / AAA / best-practice) | `axe-mapping.ts` → SC id on each finding | Strongest automatic signal |
| **Builtin / WAVE-class custom** | Every preset | `CustomFinding.wcag` | DOM heuristics; many `needs_review` |
| **IBM Equal Access** | `INTERNAL_DEEP` | `mapIbmRuleToWcag` | Second engine on live Playwright page |
| **Lighthouse a11y** | `INTERNAL_DEEP` | `lighthouseAuditToWcag` | CDP snapshot |
| **Siteimprove Alfa** | `INTERNAL_DEEP` | `alfaRuleToWcag` | ACT rules (AA filter) |
| **HTML_CodeSniffer** | `INTERNAL_DEEP` | `htmlcsCodeToWcag` | WCAG2AA sniffs |
| **A11y tree pack** | `INTERNAL_DEEP` | `a11y-tree-*` → 4.1.2 / 1.3.1 | Playwright `ariaSnapshot()` |
| **SR preview** | Dashboard `/sr-preview` + scan evidence | Tree roles/names/states | Not NVDA/JAWS/VoiceOver |
| **WCAG 2.1 gap pack** | `INTERNAL_DEEP` (`wcag21-gaps`) | SC-tagged custom rules below | Input purpose, orientation, 2.1.4, 2.5.3, 1.4.13, 4.1.3, 2.5.4, 2.5.1 |
| Other deep packs | `INTERNAL_DEEP` | Per pack | Live regions, form errors, reading order, reflow/spacing, PDF, interaction, mobile, skip-link activation |

Sales **QUICK** stays lean: axe + builtin only (no IBM/Lighthouse/Alfa/HTMLCS/a11y-tree/gap pack).

### Status legend

| Status | Meaning |
|--------|---------|
| **automated (strong)** | Reliable fail/pass signal on sampled pages for typical HTML failures (still not a page-level conformance claim). |
| **automated (partial/heuristic)** | Useful flags; false positives/negatives expected; human/AT confirmation required. |
| **not automated yet** | Manual / AT / process evidence required; silence ≠ pass. |

## Level A

| SC | Name | Status | What OpenA11y runs |
|----|------|--------|--------------------|
| **1.1.1** | Non-text Content | automated (partial/heuristic) | axe image/object/svg/area; custom images/SVG/embeds; PDF inventory; quality of alt remains human |
| **1.2.1** | Audio-only and Video-only (Prerecorded) | automated (partial/heuristic) | track / transcript heuristics; media-deep on INTERNAL_DEEP |
| **1.2.2** | Captions (Prerecorded) | automated (partial/heuristic) | axe `video-caption`; track presence only — caption quality manual |
| **1.2.3** | Audio Description or Media Alternative | not automated yet | Human judgment of description adequacy |
| **1.3.1** | Info and Relationships | automated (partial/heuristic) | axe landmarks/headings/lists/tables; custom structure/forms/tables; a11y-tree |
| **1.3.2** | Meaningful Sequence | automated (partial/heuristic) | reading-order pack (INTERNAL_DEEP); DOM vs visual sample |
| **1.3.3** | Sensory Characteristics | not automated yet | Instructions “click the red button” etc. need human review |
| **2.1.1** | Keyboard | automated (partial/heuristic) | axe keyboard/scrollable; keyboard-smoke Tab; mouse-only handlers |
| **2.1.2** | No Keyboard Trap | automated (partial/heuristic) | keyboard-smoke modal/trap heuristics; Escape probes |
| **2.1.4** | Character Key Shortcuts | automated (partial/heuristic) | **NEW** `wcag21-gaps`: accesskey/data-hotkey single chars + keydown scripts; axe `accesskeys` |
| **2.2.1** | Timing Adjustable | automated (partial/heuristic) | meta-refresh / limited timing heuristics |
| **2.2.2** | Pause, Stop, Hide | automated (partial/heuristic) | blink/marquee/autoplay heuristics |
| **2.3.1** | Three Flashes or Below Threshold | not automated yet | Flash threshold needs specialized analysis |
| **2.4.1** | Bypass Blocks | automated (partial/heuristic) | axe bypass; skip-link checks + activation (deep) |
| **2.4.2** | Page Titled | automated (strong) | axe + custom empty title |
| **2.4.3** | Focus Order | automated (partial/heuristic) | positive tabindex; autofocus; focus-order semantics |
| **2.4.4** | Link Purpose (In Context) | automated (partial/heuristic) | empty/suspicious/ambiguous link text heuristics |
| **2.5.1** | Pointer Gestures | automated (partial/heuristic) | **NEW** gesture handlers / `touch-action: none` heuristics |
| **2.5.2** | Pointer Cancellation | not automated yet | Down/up event semantics need interaction design review |
| **2.5.3** | Label in Name | automated (strong) | axe `label-content-name-mismatch`; **NEW** custom visible vs `aria-label` |
| **2.5.4** | Motion Actuation | automated (partial/heuristic) | **NEW** DeviceMotion/Orientation / shake-to-* script heuristics |
| **3.1.1** | Language of Page | automated (strong) | axe + custom lang missing/invalid |
| **3.2.1** | On Focus | automated (partial/heuristic) | limited interaction / jump-menu adjacent signals |
| **3.2.2** | On Input | automated (partial/heuristic) | select jump-menu heuristic |
| **3.3.1** | Error Identification | automated (partial/heuristic) | form-error pack (deep); aria-invalid + live-region pairing |
| **3.3.2** | Labels or Instructions | automated (partial/heuristic) | axe label rules; custom labels/fieldset/select |
| **4.1.1** | Parsing | not automated yet | Present in WCAG 2.1; **removed** in WCAG 2.2 — retained for 2.1 policies only; not scored as 2.2 |
| **4.1.2** | Name, Role, Value | automated (partial/heuristic) | axe ARIA/name rules; custom names/ARIA refs; a11y-tree unnamed controls |

## Level AA

| SC | Name | Status | What OpenA11y runs |
|----|------|--------|--------------------|
| **1.2.4** | Captions (Live) | not automated yet | Live caption process |
| **1.2.5** | Audio Description (Prerecorded) | not automated yet | Description quality |
| **1.3.4** | Orientation | automated (partial/heuristic) | **NEW** rotate-device copy, orientation CSS lock, `screen.orientation.lock` |
| **1.3.5** | Identify Input Purpose | automated (partial/heuristic) | axe autocomplete-valid; **NEW** missing autocomplete on personal-data fields |
| **1.4.3** | Contrast (Minimum) | automated (strong) | axe + contrast triage / over-image pack |
| **1.4.4** | Resize Text | automated (partial/heuristic) | viewport zoom restriction; text-spacing/zoom pack (deep) |
| **1.4.5** | Images of Text | automated (partial/heuristic) | limited; logotype/essential exceptions manual |
| **1.4.10** | Reflow | automated (partial/heuristic) | 320px reflow overflow hint |
| **1.4.11** | Non-text Contrast | automated (partial/heuristic) | axe non-text where available; UI component states still partial |
| **1.4.12** | Text Spacing | automated (partial/heuristic) | INTERNAL_DEEP text-spacing CSS injection |
| **1.4.13** | Content on Hover or Focus | automated (partial/heuristic) | **NEW** `title` tooltips + tooltip chrome dismissibility review |
| **2.4.5** | Multiple Ways | not automated yet | Site-set navigation patterns |
| **2.4.6** | Headings and Labels | automated (partial/heuristic) | empty/skipped headings; label quality still assisted |
| **2.4.7** | Focus Visible | automated (partial/heuristic) | keyboard-smoke focus-indicator heuristic |
| **3.1.2** | Language of Parts | automated (partial/heuristic) | axe `valid-lang` / lang on parts where present |
| **3.2.3** | Consistent Navigation | not automated yet | Cross-page consistency |
| **3.2.4** | Consistent Identification | not automated yet | Cross-page consistency |
| **3.3.3** | Error Suggestion | not automated yet | Suggestion quality |
| **3.3.4** | Error Prevention (Legal, Financial, Data) | not automated yet | Process / confirmation flows |
| **4.1.3** | Status Messages | automated (partial/heuristic) | live-region pack + **NEW** toast/snackbar without live region; aria-invalid without live region |

## SR-critical focus notes

| SC | Blind / SR relevance | Coverage note |
|----|----------------------|---------------|
| **1.1.1** | Alt / text alternatives | Strong on missing alt; weak on *wrong* alt |
| **1.3.1** | Structure announced by AT | Strong landmarks/headings/tables; relationships still assisted |
| **1.3.2** | Reading order | Partial reading-order pack only on INTERNAL_DEEP |
| **2.1.1 / 2.1.2** | Keyboard = SR path | Tab smoke + trap heuristics; not full app keyboard matrix |
| **2.4.1–2.4.7** | Bypass, title, order, links, headings, focus | Mix of strong (title) and partial (purpose, focus visible) |
| **3.1.1 / 3.1.2** | Language for TTS | Page lang strong; parts partial |
| **3.3.1 / 3.3.2** | Errors & labels | Labels well covered; error announcement partial |
| **4.1.2** | Name/role/value | Core axe + a11y-tree; custom widgets still risky |
| **4.1.3** | Status without focus move | Strengthened toast/live-region heuristics; dynamic timing still manual |
| **1.3.4 / 1.3.5** | Orientation / autofill purpose | Gap pack heuristics (deep) |
| **1.4.10–1.4.13** | Reflow, contrast UI, spacing, hover content | Partial packs; 1.4.13 new title/tooltip heuristics |
| **2.1.4 / 2.5.1–2.5.4** | Shortcuts, gestures, label-in-name, motion | New or strengthened gap detectors (deep); 2.5.2 still manual |

## Screen reader preview

Dashboard **Screen reader preview** (`/sr-preview`) and INTERNAL_DEEP `a11y-tree-*` use the browser accessibility tree (role / name / value / states). Useful for catching unnamed controls and empty headings. **Not** a substitute for NVDA, JAWS, or VoiceOver on real journeys — see [sr-preview.md](sr-preview.md).

## Reporting

Findings carry `wcagCriterion` (axe via `mapAxeRuleToWcag`, custom via `wcag`, IBM/Lighthouse/Alfa/HTMLCS via engine mappers). Unknown rules fall back to `4.1.2` with honesty that the primary SC may need remapping. Reports and sales briefs **must not** claim full WCAG 2.1 conformance.

## Related

- [wcag-coverage.md](wcag-coverage.md) — product-wide coverage matrix / evaluation kinds  
- [internal-deep-audit.md](internal-deep-audit.md) — INTERNAL_DEEP packs  
- [oss-engines.md](oss-engines.md) — engine licenses and page budgets  
- [sr-preview.md](sr-preview.md) — accessibility tree preview  
