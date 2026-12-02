/**
 * Pure helpers for WAVE-class custom detectors (unit-testable outside Playwright).
 * Heuristics only — findings should use needs_review where uncertain.
 */

/** Normalize visible / accessible text for comparison. */
export function normalizeAccessibleText(raw: string | null | undefined): string {
  return (raw || "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** Suspicious standalone link phrases (WAVE link_suspicious). */
const SUSPICIOUS_LINK_EXACT = new Set([
  "click here",
  "click",
  "here",
  "read more",
  "learn more",
  "more",
  "more info",
  "more information",
  "details",
  "link",
  "this link",
  "this page",
  "go",
  "go here",
  "continue",
  "download",
  "tap here",
  "press here",
  "full article",
  "full story",
]);

export function isSuspiciousLinkText(text: string): boolean {
  const n = normalizeAccessibleText(text);
  if (!n) return false;
  if (SUSPICIOUS_LINK_EXACT.has(n)) return true;
  // "click here for …" / "read more about …" still weak when short
  if (/^(click here|read more|learn more|more info)\b/.test(n) && n.length < 28) return true;
  return false;
}

/** BCP 47-ish: primary subtag 2–3 letters, optional region/script/extlang pieces. */
export function isValidLangTag(lang: string | null | undefined): boolean {
  const v = (lang || "").trim();
  if (!v) return false;
  // Reject obvious placeholders
  if (/^(null|undefined|none|n\/a|lang|xx|und)$/i.test(v)) return false;
  return /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(v);
}

/** Filename-like or placeholder alt text (WAVE alt_suspicious). */
export function isSuspiciousAltText(alt: string): boolean {
  const n = normalizeAccessibleText(alt);
  if (!n) return false;
  if (/^(image|img|photo|picture|graphic|icon|logo|spacer|blank|untitled|banner|photo\d*|img\d+)$/i.test(n))
    return true;
  if (/\.(jpe?g|png|gif|webp|svg|bmp|tiff?)(\s|$)/i.test(n)) return true;
  if (/^(dsc|img|dscn|pict|photo)[_-]?\d+/i.test(n)) return true;
  if (n.length > 150) return true; // WAVE alt_long-ish
  return false;
}

export function altsAreRedundant(alt: string, adjacentText: string): boolean {
  const a = normalizeAccessibleText(alt);
  const t = normalizeAccessibleText(adjacentText);
  if (!a || !t) return false;
  if (a === t) return true;
  // "Photo of X" vs "X" / punctuation-only diff
  const strip = (s: string) =>
    s
      .replace(/^(image|photo|picture|graphic|icon|logo)\s+(of\s+)?/i, "")
      .replace(/[^\p{L}\p{N}\s]/gu, "")
      .trim();
  const sa = strip(a);
  const st = strip(t);
  return Boolean(sa && st && sa === st);
}

export interface AccesskeyHit {
  key: string;
  selectorHint: string;
  html: string;
}

export function findAccesskeyCollisions(
  items: Array<{ key: string; selectorHint: string; html: string }>
): AccesskeyHit[] {
  const map = new Map<string, AccesskeyHit[]>();
  for (const it of items) {
    const k = normalizeAccessibleText(it.key);
    if (!k) continue;
    const arr = map.get(k) ?? [];
    arr.push(it);
    map.set(k, arr);
  }
  const out: AccesskeyHit[] = [];
  for (const [, group] of map) {
    if (group.length < 2) continue;
    out.push(...group);
  }
  return out;
}

export interface SameTextLink {
  text: string;
  hrefs: string[];
}

/** Same visible link text → different absolute URLs (WAVE-like alert). */
export function findAmbiguousSameTextLinks(
  links: Array<{ text: string; href: string }>,
  opts?: { minTextLength?: number }
): SameTextLink[] {
  const minLen = opts?.minTextLength ?? 2;
  const map = new Map<string, Set<string>>();
  for (const l of links) {
    const t = normalizeAccessibleText(l.text);
    if (t.length < minLen) continue;
    if (isSuspiciousLinkText(t)) continue; // covered by suspicious rule
    const set = map.get(t) ?? new Set();
    set.add(l.href);
    map.set(t, set);
  }
  const out: SameTextLink[] = [];
  for (const [text, hrefs] of map) {
    if (hrefs.size < 2) continue;
    out.push({ text, hrefs: [...hrefs].slice(0, 8) });
  }
  return out;
}

export interface DuplicateNamePair {
  name: string;
  count: number;
  tags: string[];
}

/**
 * Adjacent interactive controls sharing the same accessible name (ambiguous).
 * `items` should already be in document order among siblings/nearby peers.
 */
export function findDuplicateAdjacentNames(
  items: Array<{ name: string; tag: string; index: number }>,
  opts?: { maxIndexGap?: number }
): DuplicateNamePair[] {
  const maxGap = opts?.maxIndexGap ?? 2;
  const out: DuplicateNamePair[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    const na = normalizeAccessibleText(a.name);
    if (!na || na.length < 2) continue;
    for (let j = i + 1; j < items.length && items[j].index - a.index <= maxGap; j++) {
      const b = items[j];
      const nb = normalizeAccessibleText(b.name);
      if (na !== nb) continue;
      const key = `${na}|${a.index}|${b.index}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name: na, count: 2, tags: [a.tag, b.tag] });
    }
  }
  return out;
}

export function headingLevelsHaveSkip(levels: number[]): { from: number; to: number } | null {
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] - levels[i - 1] > 1) {
      return { from: levels[i - 1], to: levels[i] };
    }
  }
  return null;
}

export function isEmptyHeadingText(text: string | null | undefined): boolean {
  return !normalizeAccessibleText(text || "");
}

/** Content-sized empty-alt heuristic thresholds (px). */
export function emptyAltAppearsContentSized(width: number, height: number): boolean {
  return width >= 50 && height >= 50 && width * height >= 4_000;
}
