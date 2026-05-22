import type { Principle } from "./types.js";

/** Slug used by WAI “Understanding” URLs for most success criteria. */
export function understandingSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const FALLBACK: Record<Principle, string[]> = {
  Perceivable: [
    "Observe whether users who cannot see/hear the asset still get an equivalent.",
    "Confirm presentation changes (zoom, contrast, linearization) do not erase meaning.",
  ],
  Operable: [
    "Exercise tasks with keyboard only and with a pointer; compare outcomes.",
    "Watch for traps, timeouts, motion sickness triggers, and obscured focus during real flows.",
  ],
  Understandable: [
    "Follow representative tasks as a first-time user; note surprises and errors.",
    "Verify instructions, errors, and help occur in plain language and predictable places.",
  ],
  Robust: [
    "Spot-check with a screen reader or accessibility tree that names/roles/states track the UI.",
    "After dynamic updates, confirm assistive tech is notified without requiring a hunt for focus.",
  ],
};

/**
 * UX- and outcomes-oriented prompts for reviewers (not a substitute for normative text).
 * Paired 1:1 with IDs in `wcag22-raw.json` for complete AA-oriented coverage.
 */
export const UX_FOCUS_BY_ID: Record<string, string[]> = {
  "1.1.1": [
    "Screen-reader pass: every informative image/control has a purpose-built name or alt path.",
    "Decorative assets are ignored by AT; functional images describe action/outcome, not filename.",
  ],
  "1.2.1": [
    "Provide or link a text or audio alternative that covers the same information as audio-only/video-only.",
    "Label media alternatives clearly so users know which track matches which content.",
  ],
  "1.2.2": [
    "Turn captions on; confirm dialogue and material non-speech audio needed for plot are represented.",
    "Check sync, readability, and that captions are available in the player you ship.",
  ],
  "1.2.3": [
    "For video with action not spoken aloud, confirm audio description or a full text/media alternative.",
    "Fast cuts and on-screen text that story depends on must be reflected in description or captions.",
  ],
  "1.2.4": [
    "Live caption latency is usable; speakers identified where needed; technical terms spelled sensibly.",
    "Failure handling is visible when captions drop (retry, notice, alternate stream).",
  ],
  "1.2.5": [
    "Pause points allow blind users to receive visual-only story beats via narration.",
    "Ads or overlays do not obscure described content permanently.",
  ],
  "1.2.6": [
    "Sign feed is usable at common player sizes; not obscured; in sync with spoken content.",
  ],
  "1.2.7": [
    "When extended description pauses video, controls stay usable and orientation is preserved.",
  ],
  "1.2.8": [
    "A single alternative covers audio+visual information for prerecorded synchronized media.",
  ],
  "1.2.9": [
    "Live audio-only events have a text alternative updated at human-usable cadence.",
  ],
  "1.3.1": [
    "Landmarks, headings, lists, and tables expose structure in the accessibility tree as users expect.",
    "Visual emphasis (bold/indent/columns) is reflected semantically, not only by CSS position.",
  ],
  "1.3.2": [
    "Linearize content: reading order matches visual intent (especially flex/grid and CSS order).",
    "RTL/LTR mixes preserve meaningful sequence.",
  ],
  "1.3.3": [
    "Instructions never say “click the green button” or “circle on the right” without text labels.",
    "Icons paired with invisible-only cues also have visible text or patterns.",
  ],
  "1.3.4": [
    "Rotate device / resize: primary tasks remain reachable without forcing one orientation.",
  ],
  "1.3.5": [
    "Autofill/autocomplete improves checkout and profile tasks; verify tokens match field intent.",
  ],
  "1.3.6": [
    "Purpose of icons/regions/components is exposed so personalization tools can adapt labels.",
  ],
  "1.4.1": [
    "Simulate color-blind views: status, links, and errors use more than hue.",
    "Charts and maps include patterns/labels/legend text, not color-only legends.",
  ],
  "1.4.2": [
    "Autoplay audio does not hijack screen readers; volume/mute is obvious within the page.",
  ],
  "1.4.3": [
    "Spot-check body text, buttons, and placeholders against adjacent backgrounds (including gradients).",
    "Disabled styles remain readable or are excluded only when truly inactive.",
  ],
  "1.4.4": [
    "Zoom text to 200%: no clipped controls, overlapping labels, or horizontal marathon scrolling for reading.",
  ],
  "1.4.5": [
    "Marketing headings and UI words are real text so users can reflow/copy/translate.",
  ],
  "1.4.6": [
    "Verify critical hero text and primary CTAs exceed AA contrast where AAA is targeted.",
  ],
  "1.4.7": [
    "Speech-forward audio: background music/SFX do not swallow narration for comprehension.",
  ],
  "1.4.8": [
    "Users can soften line length, spacing, and colors without breaking layout where policy requires AAA.",
  ],
  "1.4.9": [
    "No substantive words locked in raster text except logos or legally mandated styling.",
  ],
  "1.4.10": [
    "320px-wide reflow: menus, tables, and cards remain usable or offer linear alternates.",
  ],
  "1.4.11": [
    "Icons, toggles, graph lines, and focus rings meet 3:1 against adjacent colors in each state.",
  ],
  "1.4.12": [
    "Apply bookmarklet/CSS spacing hacks: content does not collide or truncate.",
  ],
  "1.4.13": [
    "Hover tooltips/menus can be hovered onto, dismissed without moving pointer off, persist predictably.",
  ],
  "2.1.1": [
    "Every action—drag, draw, map pin—has a keyboard path or equivalent entry.",
  ],
  "2.1.2": [
    "Dialogs, embedded widgets, and plugins release focus with documented keys; no silent traps.",
  ],
  "2.1.3": [
    "Even rare drawing tools expose keyboard alternatives or palette flows without exceptions.",
  ],
  "2.1.4": [
    "Single-letter shortcuts can be turned off, remapped, or scoped to focused regions only.",
  ],
  "2.2.1": [
    "Session timers announce extensions; cart/checkout timers allow recovery >20s where required.",
  ],
  "2.2.2": [
    "Carousels, tickers, and live scores offer pause; auto-refresh rate is user-controllable.",
  ],
  "2.2.3": [
    "No artificial countdown for comprehension tasks unless tied to real-time events.",
  ],
  "2.2.4": [
    "Optional notifications can be deferred; only true emergencies interrupt forced.",
  ],
  "2.2.5": [
    "Re-auth returns user to same step with form data intact after timeout.",
  ],
  "2.2.6": [
    "Timeouts warn how long idle is allowed before data loss; privacy constraints documented.",
  ],
  "2.3.1": [
    "Scan hero videos/animations for rapid flashing; use tooling if strobing is suspected.",
  ],
  "2.3.2": [
    "Stricter flash prohibition: zero tolerance beyond three flashes per second anywhere.",
  ],
  "2.3.3": [
    "Enable prefers-reduced-motion: parallax and large transitions respect the setting.",
  ],
  "2.4.1": [
    "Skip link or landmark jump gets keyboard users past chrome to primary content quickly.",
  ],
  "2.4.2": [
    "Each tab shows a unique, task-specific title; updates on SPA route changes.",
  ],
  "2.4.3": [
    "Focus order follows visual priority; modals insert focus logically and restore on close.",
  ],
  "2.4.4": [
    "Generic “click here” links read sensibly from link text plus sentence/table context.",
  ],
  "2.4.5": [
    "Site offers search, nav, or sitemap paths to important destinations—not only deep links.",
  ],
  "2.4.6": [
    "Headings outline the page; form labels match visible text; no misleading placeholders alone.",
  ],
  "2.4.7": [
    "Focus ring never removed; custom focus meets contrast and visibility requirements.",
  ],
  "2.4.8": [
    "Multi-step flows show step X of Y or breadcrumb trail matching user mental model.",
  ],
  "2.4.9": [
    "Even out of context, link text still identifies destination (no mystery links).",
  ],
  "2.4.10": [
    "Long articles use descriptive section headings—not layout tables—for structure.",
  ],
  "2.4.11": [
    "Sticky headers/menus/chat widgets do not fully hide the focused control; scroll or reveal.",
  ],
  "2.4.12": [
    "Stricter: no part of focus indicator clipped by sticky layers or overlays.",
  ],
  "2.4.13": [
    "Measure focus outline thickness/area vs component bounds; contrast vs unfocused state ≥3:1.",
  ],
  "2.5.1": [
    "Pinch/zoom-only or edge-swipe-only features expose buttons/sliders as alternatives.",
  ],
  "2.5.2": [
    "Dangerous actions complete on release with cancel path; not only on pointer-down.",
  ],
  "2.5.3": [
    "Visible button text is included in accessible name (voice control says what users see).",
  ],
  "2.5.4": [
    "Shake-to-undo or tilt features can be disabled and replicated with standard controls.",
  ],
  "2.5.5": [
    "Touch targets ≥44×44 CSS px except inline text links with adequate spacing.",
  ],
  "2.5.6": [
    "Do not force mouse—keyboard, touch, and dictation remain available simultaneously.",
  ],
  "2.5.7": [
    "Sliders/reorder lists provide arrow buttons, numeric inputs, or tap targets instead of drag-only.",
  ],
  "2.5.8": [
    "Compact UI hits 24×24 CSS px minimum or passes spacing-circle test between neighbors.",
  ],
  "3.1.1": [
    "`lang` on `<html>` matches dominant content; screen readers pick correct pronunciation.",
  ],
  "3.1.2": [
    "Foreign phrases marked with `lang` attributes where pronunciation or braille differs.",
  ],
  "3.1.3": [
    "Jargon and idioms link to glossary or inline definitions on first use.",
  ],
  "3.1.4": [
    "Abbreviations expand on first use or via glossary lookup.",
  ],
  "3.1.5": [
    "Plain-language summary available for dense policy/medical content when targeting AAA.",
  ],
  "3.1.6": [
    "Homographs disambiguated with ruby text or glossary audio when meaning depends on pronunciation.",
  ],
  "3.2.1": [
    "Focusing a field does not auto-submit, navigate, or open panels without warning.",
  ],
  "3.2.2": [
    "Changing select boxes does not instantly navigate unless explicitly announced upfront.",
  ],
  "3.2.3": [
    "Primary nav order stable across templates at the same breakpoint unless user personalizes.",
  ],
  "3.2.4": [
    "Icons that share meaning (search, cart, language) use consistent labels and placement.",
  ],
  "3.2.5": [
    "Auto-redirects or refreshes can be canceled or turned off except when essential.",
  ],
  "3.2.6": [
    "Contact/help/chat entry points appear in the same relative order on each template variation.",
  ],
  "3.3.1": [
    "Errors pinpoint the field, are written in text, and are announced to assistive tech.",
  ],
  "3.3.2": [
    "Required formats, currency, and examples appear before submission, not only after failure.",
  ],
  "3.3.3": [
    "When the system knows the fix (e.g., ZIP format), show it; avoid generic “invalid” only.",
  ],
  "3.3.4": [
    "Legal/financial submissions include review step, undo window, or explicit confirmation checkbox.",
  ],
  "3.3.5": [
    "Context-sensitive help (sidebar, tooltip, inline) is reachable at the moment of need.",
  ],
  "3.3.6": [
    "All forms—low risk included—offer confirm/review or undo consistent with AAA policy.",
  ],
  "3.3.7": [
    "Shipping/billing data already entered persists or is selectable in later steps.",
  ],
  "3.3.8": [
    "CAPTCHA alternatives exist; password managers work; MFA does not rely on memory puzzles alone.",
  ],
  "3.3.9": [
    "Even stricter: no cognitive hurdles without fallbacks meeting AAA policy expectations.",
  ],
  "4.1.1": [
    "Legacy WCAG 2.0/2.1 only: duplicate IDs and invalid nesting can still break AT—fix under 4.1.2/Robust.",
  ],
  "4.1.2": [
    "Custom widgets expose role, accessible name, and value; state changes (pressed, expanded) update.",
  ],
  "4.1.3": [
    "Loading, success toast, inline validation, and polling results use `role=status`/`alert`/`log` appropriately.",
  ],
};

export function uxFocusFor(id: string, principle: Principle): string[] {
  const specific = UX_FOCUS_BY_ID[id];
  if (specific?.length) return specific;
  return FALLBACK[principle];
}

export function wcagUnderstandingUrl(scName: string): string {
  return `https://www.w3.org/WAI/WCAG22/Understanding/${understandingSlug(scName)}.html`;
}

export function wcagHowToMeetQuickRefUrl(): string {
  return "https://www.w3.org/WAI/WCAG22/quickref/?versions=2.2";
}
