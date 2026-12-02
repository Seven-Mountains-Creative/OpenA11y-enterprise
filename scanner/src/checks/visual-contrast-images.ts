import type { Page } from "playwright";
import {
  contrastRatioRgb,
  isLargeText,
  requiredContrastRatio,
  sampleMeetsAa,
} from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

const DEFAULT_MAX_SAMPLES = 20;

type TextSample = {
  id: string;
  text: string;
  fg: [number, number, number];
  fontSize: number;
  fontWeight: number;
  x: number;
  y: number;
  w: number;
  h: number;
  overImage: boolean;
};

/**
 * Sample large text bounding boxes against screenshot pixels (text temporarily
 * transparent) to catch contrast failures over images/gradients. Cap CPU.
 * INTERNAL_DEEP only.
 */
export async function runVisualContrastOverImages(
  page: Page,
  maxSamples = DEFAULT_MAX_SAMPLES
): Promise<CustomFinding[]> {
  const candidates = await page
    .evaluate((max) => {
      const parseRgb = (css: string): [number, number, number] | null => {
        const m = css.match(
          /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i
        );
        if (!m) return null;
        const a = m[4] !== undefined ? Number(m[4]) : 1;
        if (a < 0.2) return null;
        return [Number(m[1]), Number(m[2]), Number(m[3])];
      };

      const out: TextSample[] = [];
      const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode()) && out.length < max) {
        const text = (node.textContent || "").replace(/\s+/g, " ").trim();
        if (text.length < 4 || text.length > 120) continue;
        const parent = node.parentElement;
        if (!parent) continue;
        if (/^(SCRIPT|STYLE|NOSCRIPT|SVG|PATH|TITLE|META)$/i.test(parent.tagName)) continue;
        const st = getComputedStyle(parent);
        if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) < 0.15) continue;
        const fs = Number.parseFloat(st.fontSize) || 0;
        if (fs < 14) continue;
        const fg = parseRgb(st.color);
        if (!fg) continue;
        const r = parent.getBoundingClientRect();
        if (r.width < 20 || r.height < 10) continue;
        if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;

        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        let overImage = false;
        try {
          const stack = document.elementsFromPoint(cx, cy);
          for (const el of stack) {
            if (el === parent || parent.contains(el)) continue;
            if (el.tagName === "IMG" || el.tagName === "VIDEO" || el.tagName === "CANVAS") {
              overImage = true;
              break;
            }
            const bg = getComputedStyle(el).backgroundImage;
            if (bg && bg !== "none") {
              overImage = true;
              break;
            }
          }
          if (!overImage) {
            let cur: Element | null = parent;
            while (cur && cur !== document.body) {
              const bg = getComputedStyle(cur).backgroundImage;
              if (bg && bg !== "none") {
                overImage = true;
                break;
              }
              cur = cur.parentElement;
            }
          }
        } catch {
          /* ignore */
        }
        if (!overImage) continue;

        const id = `vc-${out.length}`;
        parent.setAttribute("data-wcag-vc", id);
        const fw = Number.parseInt(st.fontWeight, 10) || 400;
        out.push({
          id,
          text: text.slice(0, 60),
          fg,
          fontSize: fs,
          fontWeight: fw,
          x: r.left,
          y: r.top,
          w: r.width,
          h: r.height,
          overImage: true,
        });
      }
      return out;
    }, maxSamples)
    .catch(() => [] as TextSample[]);

  if (!candidates.length) return [];

  try {
    await page.evaluate(() => {
      document.querySelectorAll("[data-wcag-vc]").forEach((el) => {
        const html = el as HTMLElement;
        html.dataset.wcagVcColor = html.style.color || "";
        html.dataset.wcagVcFill = html.style.webkitTextFillColor || "";
        html.style.setProperty("color", "transparent", "important");
        html.style.setProperty("-webkit-text-fill-color", "transparent", "important");
      });
    });
  } catch {
    return [];
  }

  let shot: Buffer;
  try {
    shot = await page.screenshot({ type: "png", fullPage: false });
  } catch {
    await restoreText(page);
    return [];
  }

  await restoreText(page);

  const samples = await page
    .evaluate(
      async ({ b64, items }: { b64: string; items: TextSample[] }) => {
        const img = new Image();
        const loaded = new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("img"));
        });
        img.src = `data:image/png;base64,${b64}`;
        try {
          await loaded;
        } catch {
          return [] as Array<{
            id: string;
            text: string;
            fg: [number, number, number];
            bg: [number, number, number];
            fontSize: number;
            fontWeight: number;
          }>;
        }
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) return [];
        ctx.drawImage(img, 0, 0);
        const dpr = window.devicePixelRatio || 1;
        const out: Array<{
          id: string;
          text: string;
          fg: [number, number, number];
          bg: [number, number, number];
          fontSize: number;
          fontWeight: number;
        }> = [];
        for (const s of items) {
          const px = Math.min(canvas.width - 1, Math.max(0, Math.round((s.x + s.w / 2) * dpr)));
          const py = Math.min(canvas.height - 1, Math.max(0, Math.round((s.y + s.h / 2) * dpr)));
          // Average a small neighborhood for stability over photo backgrounds
          let r = 0;
          let g = 0;
          let b = 0;
          let n = 0;
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const x = Math.min(canvas.width - 1, Math.max(0, px + dx));
              const y = Math.min(canvas.height - 1, Math.max(0, py + dy));
              const data = ctx.getImageData(x, y, 1, 1).data;
              r += data[0];
              g += data[1];
              b += data[2];
              n += 1;
            }
          }
          out.push({
            id: s.id,
            text: s.text,
            fg: s.fg,
            bg: [r / n, g / n, b / n],
            fontSize: s.fontSize,
            fontWeight: s.fontWeight,
          });
        }
        return out;
      },
      { b64: shot.toString("base64"), items: candidates }
    )
    .catch(() => []);

  try {
    await page.evaluate(() => {
      document.querySelectorAll("[data-wcag-vc]").forEach((el) => el.removeAttribute("data-wcag-vc"));
    });
  } catch {
    /* ignore */
  }

  const findings: CustomFinding[] = [];
  for (const s of samples) {
    const large = isLargeText(s.fontSize, s.fontWeight);
    const needed = requiredContrastRatio(large);
    const ratio = contrastRatioRgb(s.fg, s.bg);
    if (sampleMeetsAa(ratio, needed)) continue;
    findings.push({
      ruleId: "custom-visual-contrast-over-image",
      wcag: "1.4.3",
      description: `Text over image/gradient (“${s.text.slice(0, 40)}”) ≈ ${ratio.toFixed(2)}:1 (needs ${needed}:1${large ? " large text" : ""}). Sampled screenshot pixels behind transparent text.`,
      severity: ratio < 2 ? "serious" : "moderate",
      issueStatus: "warning",
      selector: `[data-wcag-vc="${s.id}"]`,
      html: s.text.slice(0, 120),
      reproductionSteps: [
        `Open ${page.url()}`,
        "Inspect text painted over the image/background.",
        "Confirm contrast meets 1.4.3 (and 1.4.11 for non-text if applicable).",
      ],
    });
  }

  return findings;
}

async function restoreText(page: Page): Promise<void> {
  try {
    await page.evaluate(() => {
      document.querySelectorAll("[data-wcag-vc]").forEach((el) => {
        const html = el as HTMLElement;
        const c = html.dataset.wcagVcColor ?? "";
        const f = html.dataset.wcagVcFill ?? "";
        if (c) html.style.color = c;
        else html.style.removeProperty("color");
        if (f) html.style.webkitTextFillColor = f;
        else html.style.removeProperty("-webkit-text-fill-color");
        delete html.dataset.wcagVcColor;
        delete html.dataset.wcagVcFill;
      });
    });
  } catch {
    /* ignore */
  }
}
