import type { Page } from "playwright";

type Rgba = [number, number, number, number];

export interface AxeContrastSample {
  ratio?: number;
  fg?: string;
  bg?: string;
  expectedRatio?: number;
}

export interface ContrastRecheck {
  ratio: number;
  requiredRatio: number;
  isLargeText: boolean;
  fg: string;
  bg: string;
  passesAa: boolean;
}

export interface ContrastTriageOutcome {
  recheck: ContrastRecheck | null;
  likelyFalsePositive: boolean;
  note: string;
}

/** Pull contrast metadata axe attached to a failing node (if any). */
export function extractAxeContrastData(node: {
  any?: Array<{ data?: unknown }>;
  all?: Array<{ data?: unknown }>;
  none?: Array<{ data?: unknown }>;
}): AxeContrastSample | null {
  const checks = [...(node.any ?? []), ...(node.all ?? []), ...(node.none ?? [])];
  for (const c of checks) {
    const d = c.data as Record<string, unknown> | undefined;
    if (!d || d.contrastRatio == null) continue;
    const ratio = Number(d.contrastRatio);
    if (!Number.isFinite(ratio)) continue;
    let expectedRatio: number | undefined;
    const raw = d.expectedContrastRatio;
    if (typeof raw === "number" && Number.isFinite(raw)) {
      expectedRatio = raw;
    } else if (typeof raw === "string") {
      const m = raw.match(/([\d.]+)/);
      if (m) expectedRatio = Number(m[1]);
    }
    return {
      ratio,
      fg: typeof d.fgColor === "string" ? d.fgColor : undefined,
      bg: typeof d.bgColor === "string" ? d.bgColor : undefined,
      expectedRatio,
    };
  }
  return null;
}

/**
 * Re-measure contrast at the element’s painted center (elementsFromPoint + parent walk).
 * More reliable than axe alone on sticky headers, gradients, and layered Elementor blocks.
 */
export async function recomputeContrastAtTarget(
  page: Page,
  selector: string
): Promise<ContrastRecheck | null> {
  const loc = page.locator(selector);
  if ((await loc.count()) === 0) return null;
  try {
    return await loc.first().evaluate((target) => {
      const parseRgb = (css: string): Rgba | null => {
        const m = css.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
        if (!m) return null;
        return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
      };

      const relLum = ([r, g, b]: [number, number, number]) => {
        const lin = (c: number) => {
          const v = c / 255;
          return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      };

      const contrast = (fg: Rgba, bg: Rgba) => {
        const blend = (top: Rgba, bottom: Rgba): [number, number, number] => {
          const a = top[3] + bottom[3] * (1 - top[3]);
          if (a < 0.001) return [bottom[0], bottom[1], bottom[2]];
          return [
            (top[0] * top[3] + bottom[0] * bottom[3] * (1 - top[3])) / a,
            (top[1] * top[3] + bottom[1] * bottom[3] * (1 - top[3])) / a,
            (top[2] * top[3] + bottom[2] * bottom[3] * (1 - top[3])) / a,
          ];
        };
        const fgRgb = blend(fg, [bg[0], bg[1], bg[2], 1]);
        const l1 = relLum(fgRgb);
        const l2 = relLum([bg[0], bg[1], bg[2]]);
        const lighter = Math.max(l1, l2);
        const darker = Math.min(l1, l2);
        return (lighter + 0.05) / (darker + 0.05);
      };

      const rgbaToCss = (c: Rgba) =>
        c[3] >= 1 ? `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})` : `rgba(${c.map((n, i) => (i < 3 ? Math.round(n) : +n.toFixed(2))).join(", ")})`;

      const resolveBackground = (el: Element): Rgba => {
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (rect.width > 0 && rect.height > 0) {
          const stack = document.elementsFromPoint(cx, cy);
          let seenTarget = false;
          for (const node of stack) {
            if (node === el || el.contains(node)) {
              seenTarget = true;
              continue;
            }
            if (!seenTarget) continue;
            if (!(node instanceof Element)) continue;
            const bg = parseRgb(getComputedStyle(node).backgroundColor);
            if (bg && bg[3] > 0.08) return bg;
          }
        }
        let cur: Element | null = el.parentElement;
        while (cur) {
          const bg = parseRgb(getComputedStyle(cur).backgroundColor);
          if (bg && bg[3] > 0.08) return bg;
          cur = cur.parentElement;
        }
        return [255, 255, 255, 1];
      };

      const st = getComputedStyle(target);
      const fg = parseRgb(st.color);
      if (!fg || fg[3] < 0.05) return null;
      const bg = resolveBackground(target);
      const fs = parseFloat(st.fontSize);
      const fw = parseInt(st.fontWeight, 10);
      const isLargeText = fs >= 24 || (fs >= 18.67 && fw >= 700);
      const requiredRatio = isLargeText ? 3 : 4.5;
      const ratio = contrast(fg, bg);
      return {
        ratio: Math.round(ratio * 100) / 100,
        requiredRatio,
        isLargeText,
        fg: rgbaToCss(fg),
        bg: rgbaToCss(bg),
        passesAa: ratio >= requiredRatio - 0.01,
      };
    });
  } catch {
    return null;
  }
}

export async function triageColorContrastFinding(
  page: Page,
  selector: string,
  axeRuleId: string,
  axeSample: AxeContrastSample | null
): Promise<ContrastTriageOutcome> {
  const recheck = await recomputeContrastAtTarget(page, selector);
  if (!recheck) {
    return {
      recheck: null,
      likelyFalsePositive: false,
      note:
        "axe flagged contrast; could not re-measure at this selector (overlays, sticky headers, and background images often cause automated false positives).",
    };
  }

  const axeRatio = axeSample?.ratio;
  const axeSaysFail =
    axeRatio != null &&
    axeSample?.expectedRatio != null &&
    axeRatio < axeSample.expectedRatio - 0.01;

  const likelyFalsePositive = recheck.passesAa && (axeSaysFail || axeRuleId === "color-contrast");

  const parts: string[] = [];
  if (axeSample?.fg || axeSample?.bg) {
    parts.push(
      `axe sampled foreground ${axeSample.fg ?? "?"} on background ${axeSample.bg ?? "?"}${axeRatio != null ? ` (ratio ${axeRatio}:1)` : ""}.`
    );
  }
  parts.push(
    `Re-check at element center: ${recheck.fg} on ${recheck.bg} ≈ ${recheck.ratio}:1 (needs ${recheck.requiredRatio}:1 for ${recheck.isLargeText ? "large" : "normal"} text).`
  );
  if (likelyFalsePositive) {
    parts.push(
      "Computed contrast meets WCAG 2 AA — likely an automated false positive from overlapping layers (e.g. Elementor sticky bars, gradients, or images behind text)."
    );
  }

  return { recheck, likelyFalsePositive, note: parts.join(" ") };
}
