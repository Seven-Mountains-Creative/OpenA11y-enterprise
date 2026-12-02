/**
 * Pure helpers for WCAG 2.1 A/AA gap detectors (unit-testable without Playwright).
 * Heuristics only — page runners should emit needs_review where uncertain.
 */

import { normalizeAccessibleText } from "./detector-utils.js";

/** HTML autocomplete tokens commonly required for personal data (1.3.5). */
export const INPUT_PURPOSE_TOKENS = [
  "name",
  "given-name",
  "additional-name",
  "family-name",
  "nickname",
  "username",
  "new-password",
  "current-password",
  "organization",
  "organization-title",
  "street-address",
  "address-line1",
  "address-line2",
  "address-line3",
  "address-level1",
  "address-level2",
  "address-level3",
  "address-level4",
  "country",
  "country-name",
  "postal-code",
  "cc-name",
  "cc-given-name",
  "cc-additional-name",
  "cc-family-name",
  "cc-number",
  "cc-exp",
  "cc-exp-month",
  "cc-exp-year",
  "cc-csc",
  "cc-type",
  "transaction-currency",
  "transaction-amount",
  "language",
  "bday",
  "bday-day",
  "bday-month",
  "bday-year",
  "sex",
  "url",
  "photo",
  "tel",
  "tel-country-code",
  "tel-national",
  "tel-area-code",
  "tel-local",
  "tel-extension",
  "email",
  "impp",
] as const;

export type InputPurposeHint = {
  name?: string;
  id?: string;
  type?: string;
  placeholder?: string;
  label?: string;
  autocomplete?: string;
};

const PURPOSE_PATTERNS: Array<{ token: string; re: RegExp }> = [
  { token: "email", re: /\b(e[-_]?mail|correo)\b/i },
  { token: "tel", re: /\b(tel|phone|mobile|cell|fax)\b/i },
  { token: "given-name", re: /\b(first[-_ ]?name|given[-_ ]?name|fname|forename)\b/i },
  { token: "family-name", re: /\b(last[-_ ]?name|family[-_ ]?name|surname|lname)\b/i },
  { token: "name", re: /\b(full[-_ ]?name|your[-_ ]?name|display[-_ ]?name|contact[-_ ]?name)\b/i },
  { token: "street-address", re: /\b(street|address[-_ ]?line|mailing[-_ ]?address)\b/i },
  { token: "address-level2", re: /\b(city|town|locality)\b/i },
  { token: "address-level1", re: /\b(state|province|region)\b/i },
  { token: "postal-code", re: /\b(zip|postal|postcode|postal[-_ ]?code)\b/i },
  { token: "country", re: /\b(country)\b/i },
  { token: "organization", re: /\b(company|organization|organisation|employer)\b/i },
  { token: "bday", re: /\b(birth|dob|birthday|date[-_ ]?of[-_ ]?birth)\b/i },
  { token: "cc-number", re: /\b(card[-_ ]?number|credit[-_ ]?card|cc[-_ ]?num)\b/i },
  { token: "cc-csc", re: /\b(cvv|cvc|security[-_ ]?code|card[-_ ]?code)\b/i },
  { token: "cc-exp", re: /\b(expir|exp[-_ ]?date|cc[-_ ]?exp)\b/i },
  { token: "username", re: /\b(user[-_ ]?name|login|userid|user[-_ ]?id)\b/i },
  { token: "current-password", re: /\b(password|passwd|pwd)\b/i },
];

/** Infer an autocomplete token from field metadata, or null if purpose unclear. */
export function suggestAutocompleteToken(field: InputPurposeHint): string | null {
  const type = (field.type || "text").toLowerCase();
  if (type === "hidden" || type === "submit" || type === "button" || type === "reset" || type === "image") {
    return null;
  }
  if (type === "email") return "email";
  if (type === "tel") return "tel";
  if (type === "password") return "current-password";
  if (type === "url") return "url";

  const hay = [field.name, field.id, field.placeholder, field.label]
    .filter(Boolean)
    .join(" ");
  if (!hay.trim()) return null;

  for (const { token, re } of PURPOSE_PATTERNS) {
    if (re.test(hay)) return token;
  }
  return null;
}

/** True when a personal-data field lacks a usable autocomplete token (1.3.5). */
export function missingInputPurpose(field: InputPurposeHint): boolean {
  const suggested = suggestAutocompleteToken(field);
  if (!suggested) return false;
  const ac = (field.autocomplete || "").trim().toLowerCase();
  if (!ac || ac === "off" || ac === "on") return true;
  // Accept section-* / shipping-* / billing-* prefixes and multi-token values
  const tokens = ac.split(/\s+/).flatMap((t) => t.split("-")).filter(Boolean);
  const full = ac.replace(/^(section-\S+\s+|shipping\s+|billing\s+)/, "");
  if (full.includes(suggested)) return false;
  if (suggested === "name" && /\b(name|given-name|family-name)\b/.test(full)) return false;
  if (suggested === "tel" && /\btel\b/.test(full)) return false;
  if (suggested === "current-password" && /\b(current-password|new-password)\b/.test(full)) return false;
  // Any known purpose token present counts as programmatic purpose
  if (INPUT_PURPOSE_TOKENS.some((t) => full.includes(t) || tokens.includes(t))) return false;
  return true;
}

/** Visible label text must appear inside the accessible name (2.5.3). */
export function visibleLabelInAccessibleName(
  visibleLabel: string,
  accessibleName: string
): boolean {
  const vis = normalizeAccessibleText(visibleLabel).replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  const name = normalizeAccessibleText(accessibleName).replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  if (!vis) return true;
  if (!name) return false;
  if (name.includes(vis)) return true;
  // Word-subset: every significant visible word appears in the name
  const words = vis.split(/\s+/).filter((w) => w.length > 1);
  if (words.length === 0) return name.includes(vis);
  return words.every((w) => name.includes(w));
}

/** Single printable character without modifier looks like a 2.1.4 shortcut. */
export function isSingleCharacterShortcut(raw: string | null | undefined): boolean {
  const v = (raw || "").trim();
  if (!v) return false;
  // "g" / "G" / "a" — not "ctrl+k", "alt+shift+x", "meta+s", "Escape"
  if (/^(ctrl|control|alt|option|shift|meta|cmd|command|win)\b/i.test(v)) return false;
  if (v.length === 1 && /[A-Za-z0-9]/.test(v)) return true;
  // data-hotkey style "g" or "g then i" first token
  if (/^[A-Za-z0-9](\s|$)/.test(v) && !/[+\-]/.test(v)) return true;
  return false;
}

/** Orientation-lock / rotate-device copy heuristic (1.3.4). */
export function looksLikeOrientationLockMessage(text: string): boolean {
  const t = normalizeAccessibleText(text);
  if (!t) return false;
  return (
    /rotate (your )?(device|phone|screen|tablet)/.test(t) ||
    /please (use|switch to) (landscape|portrait)/.test(t) ||
    /(landscape|portrait) (only|mode required|orientation required)/.test(t) ||
    /best (viewed|experienced) in (landscape|portrait)/.test(t)
  );
}

/** Inline script / attribute hints of device motion APIs (2.5.4). */
export function scriptSuggestsMotionActuation(source: string): boolean {
  const s = source || "";
  if (!s.trim()) return false;
  return (
    /Device(?:Orientation|Motion)Event/.test(s) ||
    /addEventListener\s*\(\s*['"]device(?:orientation|motion)['"]/.test(s) ||
    /\.ondevice(?:orientation|motion)\b/.test(s) ||
    /\bAccelerometer\b/.test(s) ||
    /\bGyroscope\b/.test(s) ||
    /shake\s*[-_]?\s*to\s*(undo|refresh|reload|submit)/i.test(s)
  );
}

/** Toast / status chrome class heuristics without a live region (4.1.3). */
export function looksLikeStatusChromeClass(className: string): boolean {
  const c = normalizeAccessibleText(className).replace(/\s+/g, " ");
  if (!c) return false;
  return /\b(toast|snackbar|notification|alert[-_]?message|status[-_]?message|flash[-_]?message|growl|toaster)\b/.test(
    c
  );
}

/** Title-only extra content is rarely Esc-dismissible (1.4.13 heuristic). */
export function titleLooksLikeHoverContent(title: string, accessibleName: string): boolean {
  const t = normalizeAccessibleText(title);
  const n = normalizeAccessibleText(accessibleName);
  if (t.length < 8) return false;
  // Title that merely repeats the name is not "additional content"
  if (n && (t === n || n.includes(t))) return false;
  // Same words (order-insensitive) — e.g. name "Report PDF" vs title "PDF Report"
  if (n) {
    const tw = new Set(t.split(/\s+/).filter(Boolean));
    const nw = n.split(/\s+/).filter(Boolean);
    if (nw.length > 0 && nw.every((w) => tw.has(w)) && tw.size <= nw.length + 1) return false;
  }
  return true;
}

/** CSS/media text that locks layout to one orientation (1.3.4). */
export function cssSuggestsOrientationLock(cssText: string): boolean {
  const s = cssText || "";
  if (!/@media[^{]*orientation\s*:\s*(portrait|landscape)/i.test(s)) return false;
  // Common anti-pattern: hide everything / show rotate message in the other orientation
  return (
    /display\s*:\s*none/i.test(s) ||
    /visibility\s*:\s*hidden/i.test(s) ||
    /rotate/i.test(s) ||
    /overflow\s*:\s*hidden/i.test(s)
  );
}

/** Multipoint / path gesture handler names (2.5.1 heuristic). */
export function looksLikePathGestureHandler(attrOrCode: string): boolean {
  const s = attrOrCode || "";
  return (
    /(?:^|[^a-z])(?:on)?(gesturestart|gesturechange|gestureend)\b/i.test(s) ||
    /\b(pinch|swipe|twotouch|multi[-_]?touch|path[-_]?gesture)\b/i.test(s) ||
    /touch-action\s*:\s*none/i.test(s)
  );
}
