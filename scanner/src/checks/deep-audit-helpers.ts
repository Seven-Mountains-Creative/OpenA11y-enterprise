/**
 * Pure helpers for internal-deep automations (unit-testable without Playwright).
 */

export function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** True when frame URL is a different origin than the embedding page (not blank/srcdoc). */
export function isCrossOriginFrameUrl(pageUrl: string, frameUrl: string): boolean {
  if (!frameUrl || /^(about:blank|about:srcdoc|data:)/i.test(frameUrl)) return false;
  const pageOrigin = originOf(pageUrl);
  const frameOrigin = originOf(frameUrl);
  if (!pageOrigin || !frameOrigin) return false;
  return pageOrigin !== frameOrigin;
}

/** Same-origin nested document we can potentially evaluate. */
export function isSameOriginFrameUrl(pageUrl: string, frameUrl: string): boolean {
  if (!frameUrl || /^(about:blank|about:srcdoc|data:)/i.test(frameUrl)) return false;
  const pageOrigin = originOf(pageUrl);
  const frameOrigin = originOf(frameUrl);
  if (!pageOrigin || !frameOrigin) return false;
  return pageOrigin === frameOrigin;
}

const PDF_EXT_RE = /\.pdf(?:$|[?#])/i;

/** Absolute or relative href that resolves to a PDF document URL. */
export function isPdfHref(href: string, baseUrl?: string): boolean {
  const raw = (href || "").trim();
  if (!raw || /^(javascript:|mailto:|tel:|sms:|#)/i.test(raw)) return false;
  try {
    const u = baseUrl ? new URL(raw, baseUrl) : new URL(raw, "https://example.invalid/");
    if (PDF_EXT_RE.test(u.pathname) || PDF_EXT_RE.test(u.href)) return true;
    const ct = u.searchParams.get("type") || u.searchParams.get("format");
    if (ct && /pdf/i.test(ct)) return true;
    return false;
  } catch {
    return PDF_EXT_RE.test(raw);
  }
}

export function isSameOriginHref(href: string, pageUrl: string): boolean {
  try {
    const pageOrigin = new URL(pageUrl).origin;
    const u = new URL(href, pageUrl);
    return u.origin === pageOrigin;
  } catch {
    return false;
  }
}

export interface FocusStopSample {
  /** Stable-ish identity for cycle detection. */
  identity: string;
  tag: string;
  /** Outline / ring / border that suggests a visible focus indicator. */
  hasVisibleFocusIndicator: boolean;
  insideModal: boolean;
}

export interface KeyboardSmokeAnalysis {
  tabStopCount: number;
  visibleFocusCount: number;
  /** True when Tab never left body/documentElement. */
  zeroTabStops: boolean;
  /** True when we got stops but none showed a focus indicator heuristic. */
  noVisibleFocus: boolean;
  /** Modal open + focus never moved across repeated Tabs. */
  focusTrapSuspicion: boolean;
  /** Modal open + zero focusable stops reached inside it. */
  modalNoFocusables: boolean;
}

/**
 * Analyze Tab samples collected by Playwright keyboard smoke.
 * `samples` should exclude the initial pre-Tab body focus.
 */
export function analyzeKeyboardSmokeSamples(
  samples: FocusStopSample[],
  opts?: { modalPresent?: boolean }
): KeyboardSmokeAnalysis {
  const modalPresent = opts?.modalPresent === true;
  const identities = samples.map((s) => s.identity);
  const distinct = new Set(identities.filter(Boolean));
  const tabStopCount = distinct.size;
  const visibleFocusCount = samples.filter((s) => s.hasVisibleFocusIndicator).length;
  const zeroTabStops = tabStopCount === 0;
  const noVisibleFocus = tabStopCount > 0 && visibleFocusCount === 0;

  let focusTrapSuspicion = false;
  let modalNoFocusables = false;
  if (modalPresent) {
    const inside = samples.filter((s) => s.insideModal);
    if (samples.length >= 6 && distinct.size <= 1) {
      focusTrapSuspicion = true;
    }
    if (samples.length >= 4 && inside.length === 0) {
      modalNoFocusables = true;
    }
    // Stuck on one control inside a modal with no movement across many Tabs.
    if (inside.length >= 8 && distinct.size === 1) {
      focusTrapSuspicion = true;
    }
  }

  return {
    tabStopCount,
    visibleFocusCount,
    zeroTabStops,
    noVisibleFocus,
    focusTrapSuspicion,
    modalNoFocusables,
  };
}

/** Summarize PDF inventory for a single finding description. */
export function describePdfInventory(urls: string[], maxSamples = 5, deepAutomated = false): string {
  const unique = [...new Set(urls)];
  const samples = unique.slice(0, maxSamples);
  const extra = unique.length > maxSamples ? ` (+${unique.length - maxSamples} more)` : "";
  const list = samples.length ? ` Samples: ${samples.join(", ")}${extra}.` : "";
  const trail = deepAutomated
    ? " Deep packs also automate tagged/text-layer/encryption triage on these URLs."
    : " Automated HTML axe cannot certify PDF accessibility — use a PDF checker (PAC, Adobe, etc.) and manual/AT review.";
  return `Found ${unique.length} same-origin PDF link(s) on this page.` + trail + list;
}

export interface PdfByteHeuristics {
  hasPdfHeader: boolean;
  encrypted: boolean;
  hasMarkInfo: boolean;
  hasStructTreeRoot: boolean;
  hasTextOperators: boolean;
  byteLength: number;
}

/** Lightweight same-process PDF byte heuristics (complements pdf-ua-inspector). */
export function analyzePdfByteHeuristics(bytes: Uint8Array): PdfByteHeuristics {
  const byteLength = bytes.byteLength;
  const head = decodeLatin1(bytes, 0, Math.min(bytes.length, 16));
  const hasPdfHeader = head.startsWith("%PDF");
  // Scan a capped window for keywords (enough for catalog flags on typical docs)
  const windowSize = Math.min(bytes.length, 2_000_000);
  const text = decodeLatin1(bytes, 0, windowSize);
  const encrypted = /\/Encrypt[\s\/\<\[]/.test(text);
  const hasMarkInfo = /\/MarkInfo[\s\/\<\[]/.test(text) && /\/Marked\s*true/i.test(text);
  const hasStructTreeRoot = /\/StructTreeRoot[\s\/\<\[]/.test(text);
  // Text-showing operators in content streams
  const hasTextOperators = /(?<![A-Za-z])(?:Tj|TJ|T\*|')(?![A-Za-z])/.test(text);
  return {
    hasPdfHeader,
    encrypted,
    hasMarkInfo,
    hasStructTreeRoot,
    hasTextOperators,
    byteLength,
  };
}

function decodeLatin1(bytes: Uint8Array, start: number, end: number): string {
  let s = "";
  for (let i = start; i < end; i++) s += String.fromCharCode(bytes[i]!);
  return s;
}

export function summarizePdfAutomation(opts: {
  tagged: boolean;
  textLayer: boolean;
  encrypted: boolean;
  extractOk: boolean;
}): string {
  const parts = [
    opts.tagged ? "tagged structure detected" : "untagged / no structure tree",
    opts.textLayer ? "text operators present" : "no text layer operators",
    opts.encrypted ? "encrypted" : "not encrypted",
    opts.extractOk ? "extract permission OK" : "extract permission blocked",
  ];
  return parts.join("; ");
}

/** Relative luminance (sRGB 0–255). */
export function relativeLuminanceRgb(rgb: [number, number, number]): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

export function contrastRatioRgb(fg: [number, number, number], bg: [number, number, number]): number {
  const l1 = relativeLuminanceRgb(fg);
  const l2 = relativeLuminanceRgb(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isLargeText(fontSizePx: number, fontWeight: number): boolean {
  return fontSizePx >= 24 || (fontSizePx >= 18.67 && fontWeight >= 700);
}

export function requiredContrastRatio(large: boolean): number {
  return large ? 3 : 4.5;
}

export function sampleMeetsAa(ratio: number, needed: number): boolean {
  return ratio >= needed - 0.01;
}

/** Heuristic: link text/href suggests a transcript or captions document. */
export function looksLikeTranscriptLink(text: string, href = ""): boolean {
  const blob = `${text} ${href}`.toLowerCase();
  return (
    /transcript|captions?|subtitles?|text\s*version|video\s*text|descriptive\s*transcript/.test(
      blob
    ) || /\.(vtt|srt)(?:$|[?#])/i.test(href)
  );
}

export interface IbmResultRow {
  ruleId?: string;
  level?: string;
  message?: string;
  snippet?: string;
  path?: Record<string, string>;
}

/** Map IBM Equal Access levels into our finding severity/status. */
export function ibmLevelToFinding(
  level: string | undefined
): { severity: CustomFindingSeverity; issueStatus: "warning" | "needs_review" | "fail" } | null {
  const l = (level || "").toLowerCase();
  if (l === "violation") return { severity: "serious", issueStatus: "warning" };
  if (l === "potentialviolation") return { severity: "moderate", issueStatus: "needs_review" };
  if (l === "recommendation" || l === "potentialrecommendation") {
    return { severity: "minor", issueStatus: "needs_review" };
  }
  if (l === "manual") return { severity: "moderate", issueStatus: "needs_review" };
  return null;
}

type CustomFindingSeverity = "minor" | "moderate" | "serious" | "critical";

/** Best-effort IBM ruleId → WCAG SC (fallback 4.1.2). */
export function mapIbmRuleToWcag(ruleId: string): string {
  const id = ruleId.toLowerCase();
  if (/img|image|alt|object|svg/.test(id)) return "1.1.1";
  if (/contrast|color/.test(id)) return "1.4.3";
  if (/caption|media|video|audio/.test(id)) return "1.2.2";
  if (/autocomplete|input.?purpose/.test(id)) return "1.3.5";
  if (/orientation/.test(id)) return "1.3.4";
  if (/label.?in.?name|visible.?label/.test(id)) return "2.5.3";
  if (/accesskey|character.?key|shortcut/.test(id)) return "2.1.4";
  if (/status.?message|aria.?live|live.?region/.test(id)) return "4.1.3";
  if (/motion|deviceorientation|devicemotion/.test(id)) return "2.5.4";
  if (/label|input|form/.test(id)) return "3.3.2";
  if (/lang|language/.test(id)) return "3.1.1";
  if (/title|document/.test(id)) return "2.4.2";
  if (/heading|landmark|list|table|structure/.test(id)) return "1.3.1";
  if (/keyboard|focus|tabindex|bypass/.test(id)) return "2.1.1";
  if (/link/.test(id)) return "2.4.4";
  if (/aria|role|name/.test(id)) return "4.1.2";
  return "4.1.2";
}

/** Strip engine prefixes so axe / Lighthouse / IBM / Alfa / HTMLCS / interaction-axe rows can dedupe. */
export function normalizeEngineRuleId(ruleId: string): string {
  return String(ruleId || "")
    .trim()
    .toLowerCase()
    .replace(/^custom-interaction-axe-/, "")
    .replace(/^custom-mobile-axe-/, "")
    .replace(/^lighthouse-/, "")
    .replace(/^ibm-/, "")
    .replace(/^alfa-/, "")
    .replace(/^htmlcs-/, "")
    .replace(/^qualweb-/, "")
    .replace(/^axe-/, "")
    .replace(/^custom-/, "");
}

/** HTML_CodeSniffer message type → severity/status. */
export function htmlcsTypeToSeverity(
  type: number | undefined
): { severity: CustomFindingSeverity; issueStatus: "warning" | "needs_review" | "fail" } {
  // HTMLCS.ERROR = 1, WARNING = 2, NOTICE = 3
  if (type === 1) return { severity: "serious", issueStatus: "warning" };
  if (type === 2) return { severity: "moderate", issueStatus: "needs_review" };
  return { severity: "minor", issueStatus: "needs_review" };
}

/** Best-effort HTMLCS code → WCAG SC (codes look like WCAG2AA.Principle1.Guideline1_1.1_1_1.H37). */
export function htmlcsCodeToWcag(code: string): string {
  const m = /(\d)_(\d)_(\d)/.exec(String(code || ""));
  if (m) return `${m[1]}.${m[2]}.${m[3]}`;
  const id = String(code || "").toLowerCase();
  if (/1_1_1|h37|img|alt/.test(id)) return "1.1.1";
  if (/1_4_3|contrast|g18|g145/.test(id)) return "1.4.3";
  if (/2_4_1|bypass|skip/.test(id)) return "2.4.1";
  if (/2_4_2|title/.test(id)) return "2.4.2";
  if (/3_1_1|lang|h57/.test(id)) return "3.1.1";
  if (/3_3_2|label/.test(id)) return "3.3.2";
  if (/1_3_1|heading|table|list/.test(id)) return "1.3.1";
  if (/2_4_4|link/.test(id)) return "2.4.4";
  if (/4_1_2|aria|name|role/.test(id)) return "4.1.2";
  return "4.1.2";
}

/** Best-effort Alfa SIA-R## → WCAG SC. */
export function alfaRuleToWcag(ruleNum: string): string {
  const n = String(ruleNum || "").replace(/^r/i, "");
  const table: Record<string, string> = {
    "1": "2.4.2",
    "2": "3.1.1",
    "4": "3.1.2",
    "8": "1.1.1",
    "9": "1.1.1",
    "11": "4.1.2",
    "12": "1.3.1",
    "13": "2.4.4",
    "14": "2.4.4",
    "15": "1.3.1",
    "16": "1.3.1",
    "17": "1.3.1",
    "18": "1.3.1",
    "19": "1.3.1",
    "20": "1.3.1",
    "21": "1.3.1",
    "22": "1.3.1",
    "23": "1.3.1",
    "28": "2.4.1",
    "35": "1.4.3",
    "37": "1.4.3",
    "38": "1.4.3",
    "39": "1.4.3",
    "41": "2.4.4",
    "42": "4.1.2",
    "45": "1.3.1",
    "46": "1.3.1",
    "53": "1.3.1",
    "57": "1.3.1",
    "61": "2.4.5",
    "62": "1.4.3",
    "64": "1.4.4",
    "65": "1.4.3",
    "66": "1.4.3",
    "67": "1.3.1",
    "68": "1.3.1",
    "69": "1.4.3",
    "70": "2.4.2",
    "74": "1.2.2",
    "78": "2.4.6",
    "83": "1.4.3",
    "84": "1.4.3",
    "85": "1.4.3",
    "86": "1.4.3",
    "87": "1.4.4",
    "90": "4.1.2",
    "91": "4.1.2",
    "92": "4.1.2",
    "93": "4.1.2",
    "95": "1.3.1",
    "111": "2.5.5",
  };
  return table[n] || "4.1.2";
}

export interface A11yTreeNode {
  role?: string;
  name?: string;
  level?: number;
  disabled?: boolean;
  focused?: boolean;
  checked?: boolean | "mixed";
  pressed?: boolean | "mixed";
  expanded?: boolean;
  children?: A11yTreeNode[];
  /** Flattened depth */
  depth?: number;
}

const INTERACTIVE_ROLES = new Set([
  "button",
  "link",
  "textbox",
  "checkbox",
  "radio",
  "combobox",
  "listbox",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "treeitem",
]);

export function flattenA11yTree(root: A11yTreeNode, maxNodes = 400): A11yTreeNode[] {
  const out: A11yTreeNode[] = [];
  const walk = (n: A11yTreeNode, depth: number) => {
    if (out.length >= maxNodes) return;
    out.push({ ...n, depth, children: undefined });
    for (const c of n.children || []) walk(c, depth + 1);
  };
  walk(root, 0);
  return out;
}

/**
 * Parse Playwright `ariaSnapshot()` YAML into a shallow tree.
 * Format examples: `- button "Save"`, `- heading "Title" [level=1]`, `- link:`
 */
export function parseAriaSnapshotYaml(yaml: string): A11yTreeNode[] {
  const lines = String(yaml || "")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  const roots: A11yTreeNode[] = [];
  const stack: Array<{ depth: number; node: A11yTreeNode }> = [];

  for (const line of lines) {
    const m = /^(\s*)-\s+(.+)$/.exec(line);
    if (!m) continue;
    const indent = m[1]!.length;
    const depth = Math.floor(indent / 2);
    const rest = m[2]!.trim();

    // role "name" [attrs]  OR  role:  OR  text: "…"  OR  /name/
    let role = "";
    let name = "";
    let level: number | undefined;

    const named = /^([a-z0-9]+)(?:\s+"([^"]*)")?(?:\s+(\[[^\]]*\]))?:?\s*$/i.exec(rest);
    const textOnly = /^text:\s+"([^"]*)"\s*$/i.exec(rest);
    if (textOnly) {
      role = "text";
      name = textOnly[1] || "";
    } else if (named) {
      role = (named[1] || "").toLowerCase();
      name = named[2] || "";
      const attrs = named[3] || "";
      const lvl = /level=(\d+)/i.exec(attrs);
      if (lvl) level = Number(lvl[1]);
      if (/\[disabled\]/i.test(attrs)) {
        /* keep for analyze */
      }
    } else {
      continue;
    }

    const node: A11yTreeNode = {
      role,
      name,
      level,
      disabled: /\bdisabled\b/i.test(rest),
      children: [],
      depth,
    };

    while (stack.length && stack[stack.length - 1]!.depth >= depth) stack.pop();
    if (stack.length === 0) {
      roots.push(node);
    } else {
      const parent = stack[stack.length - 1]!.node;
      parent.children = parent.children || [];
      parent.children.push(node);
    }
    stack.push({ depth, node });
  }

  return roots;
}

export function analyzeA11yTreeNode(node: A11yTreeNode): Array<{
  ruleId: string;
  wcag: string;
  description: string;
  severity: CustomFindingSeverity;
  issueStatus: "warning" | "needs_review" | "fail";
}> {
  const role = (node.role || "").toLowerCase();
  if (!role || role === "none" || role === "presentation" || role === "generic" || role === "group") {
    return [];
  }
  const name = (node.name || "").trim();
  const out: Array<{
    ruleId: string;
    wcag: string;
    description: string;
    severity: CustomFindingSeverity;
    issueStatus: "warning" | "needs_review" | "fail";
  }> = [];

  if (INTERACTIVE_ROLES.has(role) && !name && !node.disabled) {
    out.push({
      ruleId: `a11y-tree-unnamed-${role}`,
      wcag: role === "link" ? "2.4.4" : "4.1.2",
      description: `Accessibility tree: interactive role \`${role}\` has an empty accessible name (screen readers announce the role only).`,
      severity: "serious",
      issueStatus: "warning",
    });
  }

  if (role === "img" && !name) {
    out.push({
      ruleId: "a11y-tree-unnamed-img",
      wcag: "1.1.1",
      description: "Accessibility tree: image role has an empty accessible name.",
      severity: "serious",
      issueStatus: "warning",
    });
  }

  return out;
}

/** Lighthouse audit id → WCAG SC (many mirror axe ids). */
export function lighthouseAuditToWcag(auditId: string): string | undefined {
  const id = normalizeEngineRuleId(auditId);
  const table: Record<string, string> = {
    "button-name": "4.1.2",
    "link-name": "2.4.4",
    "image-alt": "1.1.1",
    "input-image-alt": "1.1.1",
    "label": "3.3.2",
    "color-contrast": "1.4.3",
    "document-title": "2.4.2",
    "html-has-lang": "3.1.1",
    "html-lang-valid": "3.1.1",
    "meta-viewport": "1.4.4",
    "frame-title": "4.1.2",
    "object-alt": "1.1.1",
    "video-caption": "1.2.2",
    "aria-allowed-attr": "4.1.2",
    "aria-required-attr": "4.1.2",
    "aria-valid-attr-value": "4.1.2",
    "aria-roles": "4.1.2",
    "aria-command-name": "4.1.2",
    "aria-input-field-name": "4.1.2",
    "aria-toggle-field-name": "4.1.2",
    "aria-hidden-focus": "4.1.2",
    "duplicate-id-aria": "4.1.2",
    "heading-order": "1.3.1",
    "list": "1.3.1",
    "listitem": "1.3.1",
    "definition-list": "1.3.1",
    "dlitem": "1.3.1",
    "td-headers-attr": "1.3.1",
    "th-has-data-cells": "1.3.1",
    "bypass": "2.4.1",
    "tabindex": "2.4.3",
    "target-size": "2.5.8",
    accesskeys: "2.1.4",
    "label-content-name-mismatch": "2.5.3",
    "autocomplete-valid": "1.3.5",
    "autocomplete-appropriate": "1.3.5",
    "valid-lang": "3.1.2",
    "skip-link": "2.4.1",
  };
  return table[id];
}

export function lighthouseScoreToSeverity(
  score: number | null | undefined
): "minor" | "moderate" | "serious" | "critical" {
  if (score === 0) return "serious";
  if (score != null && score < 0.5) return "moderate";
  return "minor";
}

/** WCAG 1.4.12 text-spacing CSS injection used by the deep pack. */
export const WCAG_TEXT_SPACING_CSS = `
* {
  line-height: 1.5 !important;
  letter-spacing: 0.12em !important;
  word-spacing: 0.16em !important;
}
p, li, h1, h2, h3, h4, h5, h6, dd, dt, blockquote, figcaption, td, th, label, span, a, button {
  line-height: 1.5 !important;
  letter-spacing: 0.12em !important;
  word-spacing: 0.16em !important;
}
`;

export interface RectSample {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

export interface TargetSizePairIssue {
  kind: "too-small" | "too-close";
  aIndex: number;
  bIndex: number;
  aW: number;
  aH: number;
  gap: number;
}

/**
 * 2.5.8-style heuristics: targets under 24×24 CSS px, or under 24px with
 * adjacent interactive controls closer than the spacing exception allows.
 */
export function analyzeTargetSizeSpacing(
  rects: RectSample[],
  opts?: { minSize?: number; minGap?: number; maxPairs?: number }
): TargetSizePairIssue[] {
  const minSize = opts?.minSize ?? 24;
  const minGap = opts?.minGap ?? 8;
  const maxPairs = opts?.maxPairs ?? 40;
  const out: TargetSizePairIssue[] = [];

  for (let i = 0; i < rects.length; i++) {
    const a = rects[i]!;
    if (a.width < 1 || a.height < 1) continue;
    if (a.width < minSize || a.height < minSize) {
      out.push({
        kind: "too-small",
        aIndex: i,
        bIndex: -1,
        aW: a.width,
        aH: a.height,
        gap: 0,
      });
      if (out.length >= maxPairs) return out;
    }

    for (let j = i + 1; j < rects.length; j++) {
      const b = rects[j]!;
      const hx = a.right < b.left ? b.left - a.right : b.right < a.left ? a.left - b.right : 0;
      const hy = a.bottom < b.top ? b.top - a.bottom : b.bottom < a.top ? a.top - b.bottom : 0;
      const overlapping =
        !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
      const gap = overlapping ? 0 : hx > 0 && hy > 0 ? Math.hypot(hx, hy) : Math.max(hx, hy);
      const aSmall = a.width < minSize || a.height < minSize;
      const bSmall = b.width < minSize || b.height < minSize;
      // Small targets need spacing room toward neighboring controls (2.5.8 exception shape).
      if ((aSmall || bSmall) && gap <= minGap) {
        // Ignore pairs that are far apart on the other axis
        if (!overlapping && (hx > 48 || hy > 48)) continue;
        out.push({
          kind: "too-close",
          aIndex: i,
          bIndex: j,
          aW: Math.min(a.width, b.width),
          aH: Math.min(a.height, b.height),
          gap: Math.round(gap * 10) / 10,
        });
        if (out.length >= maxPairs) return out;
      }
    }
  }
  return out;
}

export interface FocusableOrderSample {
  domIndex: number;
  visualRank: number;
  top: number;
  left: number;
}

/**
 * Flag focusable pairs where DOM order and visual top-left order disagree strongly.
 * Returns count of inverted adjacent pairs in a sample window.
 */
export function countReadingOrderInversions(
  samples: Array<{ domIndex: number; top: number; left: number }>,
  opts?: { yTolerance?: number }
): number {
  if (samples.length < 2) return 0;
  const yTol = opts?.yTolerance ?? 12;
  const visual = [...samples].sort((a, b) => {
    if (Math.abs(a.top - b.top) > yTol) return a.top - b.top;
    return a.left - b.left;
  });
  const visualRank = new Map<number, number>();
  visual.forEach((s, i) => visualRank.set(s.domIndex, i));

  let inversions = 0;
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i]!;
    const b = samples[i + 1]!;
    const ra = visualRank.get(a.domIndex) ?? i;
    const rb = visualRank.get(b.domIndex) ?? i + 1;
    // Adjacent in DOM but visual order is reversed by more than one slot
    if (ra > rb + 0) {
      // Only count when they are not roughly same visual row going L→R already handled
      if (Math.abs(a.top - b.top) > yTol || a.left > b.left + 40) {
        inversions += 1;
      }
    }
  }
  return inversions;
}

export interface CoverageGapCandidate {
  url: string;
  score: number;
  reason: string;
}

/**
 * Compare in-nav / discovered same-origin links against the scanned set.
 * Returns high-value unscanned URLs as coverage gaps.
 */
export function findCoverageGaps(
  scannedUrls: string[],
  discoveredUrls: string[],
  opts?: { seedUrl?: string; maxGaps?: number; minScore?: number; scoreFn?: (url: string, seed?: string) => number }
): CoverageGapCandidate[] {
  const scanned = new Set(
    scannedUrls.map((u) => {
      try {
        const x = new URL(u);
        x.hash = "";
        return x.href;
      } catch {
        return u;
      }
    })
  );
  const minScore = opts?.minScore ?? 150;
  const maxGaps = opts?.maxGaps ?? 15;
  const scoreFn =
    opts?.scoreFn ??
    ((url: string, seed?: string) => {
      try {
        const path = (new URL(url).pathname.replace(/\/+$/, "") || "/").toLowerCase();
        let score = 10;
        if (path === "/") score += 900;
        if (
          /^\/(about|about-us|company|contact|contact-us|support|services?|solutions?|products?|pricing|accessibility|privacy|terms)(\/|$)/i.test(
            path
          )
        ) {
          score += 200;
        }
        if (seed) {
          try {
            const seedPath = (new URL(seed).pathname.replace(/\/+$/, "") || "/").toLowerCase();
            if (path === seedPath) score += 1000;
          } catch {
            /* ignore */
          }
        }
        return score;
      } catch {
        return 0;
      }
    });

  const gaps: CoverageGapCandidate[] = [];
  const seen = new Set<string>();
  for (const raw of discoveredUrls) {
    let href = raw;
    try {
      const x = new URL(raw);
      x.hash = "";
      href = x.href;
    } catch {
      /* keep */
    }
    if (seen.has(href) || scanned.has(href)) continue;
    seen.add(href);
    const score = scoreFn(href, opts?.seedUrl);
    if (score < minScore) continue;
    gaps.push({
      url: href,
      score,
      reason: score >= 200 ? "high-value path pattern" : "nav/discovered link",
    });
  }
  gaps.sort((a, b) => b.score - a.score || a.url.localeCompare(b.url));
  return gaps.slice(0, maxGaps);
}

/** Required field without aria-invalid / describedby / errormessage association pattern. */
export function requiredFieldLacksErrorAssociation(opts: {
  required: boolean;
  ariaInvalid: string | null;
  ariaDescribedby: string | null;
  ariaErrormessage: string | null;
  describedbyResolves: boolean;
  errormessageResolves: boolean;
  hasAriaRequired: boolean;
}): boolean {
  if (!opts.required && !opts.hasAriaRequired) return false;
  // Already marked invalid with an associated message — OK for this detector
  if ((opts.ariaInvalid === "true" || opts.ariaInvalid === "grammar" || opts.ariaInvalid === "spelling") &&
      ((opts.ariaDescribedby && opts.describedbyResolves) ||
        (opts.ariaErrormessage && opts.errormessageResolves))) {
    return false;
  }
  // No error-association affordance present at all on a required control
  const hasAssociationHook =
    Boolean(opts.ariaDescribedby) ||
    Boolean(opts.ariaErrormessage) ||
    opts.ariaInvalid === "true";
  return !hasAssociationHook;
}

export function isEmptyLiveRegion(opts: {
  ariaLive: string | null;
  role: string | null;
  textLength: number;
  hasVisibleChildren: boolean;
}): boolean {
  const live = (opts.ariaLive || "").toLowerCase();
  const role = (opts.role || "").toLowerCase();
  const isLive =
    (live && live !== "off") ||
    role === "alert" ||
    role === "status" ||
    role === "log" ||
    role === "timer" ||
    role === "marquee";
  if (!isLive) return false;
  return opts.textLength === 0 && !opts.hasVisibleChildren;
}

export function alertRoleMisuseHeuristic(opts: {
  role: string | null;
  ariaLive: string | null;
  textLength: number;
  inDialog: boolean;
}): boolean {
  if ((opts.role || "").toLowerCase() !== "alert") return false;
  // Empty persistent alert chrome, or alert used as a static page banner with long copy
  if (opts.textLength === 0) return true;
  if (!opts.inDialog && opts.textLength > 280 && (opts.ariaLive || "").toLowerCase() !== "assertive") {
    return true;
  }
  return false;
}

export function progressbarLacksName(opts: {
  role: string | null;
  tag: string;
  ariaLabel: string | null;
  ariaLabelledby: string | null;
  labelledbyResolves: boolean;
  title: string | null;
  textLength: number;
}): boolean {
  const isBar =
    (opts.role || "").toLowerCase() === "progressbar" || opts.tag.toLowerCase() === "progress";
  if (!isBar) return false;
  if ((opts.ariaLabel || "").trim()) return false;
  if ((opts.ariaLabelledby || "").trim() && opts.labelledbyResolves) return false;
  if ((opts.title || "").trim()) return false;
  if (opts.textLength > 0) return false;
  return true;
}
