import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/**
 * Emulate prefers-reduced-motion and forced-colors; emit concrete heuristics.
 * 2.3.3 findings are AAA (excluded from SCORE_VERSION 5 A/AA health number).
 */
export async function runMediaPreferenceChecks(page: Page): Promise<CustomFinding[]> {
  const out: CustomFinding[] = [];

  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const motion = await page.evaluate(() => {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      if (!mq.matches) return { matched: false, runningLong: 0 };
      let runningLong = 0;
      const nodes = document.body ? document.body.querySelectorAll("*") : [];
      for (let i = 0; i < nodes.length && runningLong < 30; i++) {
        const el = nodes[i] as Element;
        const anims =
          typeof (el as HTMLElement).getAnimations === "function"
            ? (el as HTMLElement).getAnimations()
            : [];
        for (const a of anims) {
          if (a.playState !== "running") continue;
          const timing = a.effect?.getComputedTiming?.();
          const duration = typeof timing?.duration === "number" ? timing.duration : 0;
          const iterations = timing?.iterations;
          const infinite = iterations === Infinity || iterations === Number.POSITIVE_INFINITY;
          if (duration > 250 || infinite) runningLong += 1;
        }
      }
      return { matched: true, runningLong };
    });

    if (motion.matched && motion.runningLong >= 3) {
      out.push({
        ruleId: "custom-reduced-motion-animations-active",
        wcag: "2.3.3",
        description: `Under prefers-reduced-motion: reduce, ~${motion.runningLong} long-running CSS animation(s) were still active — verify motion can be disabled (2.3.3 AAA; also review 2.2.2).`,
        severity: "moderate",
        issueStatus: "warning",
        reproductionSteps: [
          `Open ${page.url()}`,
          "Enable prefers-reduced-motion: reduce in OS/DevTools.",
          "Confirm decorative/non-essential animations stop or greatly reduce.",
        ],
      });
    }
  } catch {
    /* emulate/evaluate optional */
  } finally {
    try {
      await page.emulateMedia({ reducedMotion: "no-preference" });
    } catch {
      /* ignore */
    }
  }

  try {
    await page.emulateMedia({ forcedColors: "active" });
    const forced = await page.evaluate(() => {
      const mq = window.matchMedia("(forced-colors: active)");
      if (!mq.matches) return { matched: false, adjustNone: 0 };
      let adjustNone = 0;
      const sel =
        "a[href], button, [role='button'], input, select, textarea, [tabindex]:not([tabindex='-1'])";
      document.querySelectorAll(sel).forEach((el, idx) => {
        if (idx > 120) return;
        const st = getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden") return;
        if ((st as CSSStyleDeclaration & { forcedColorAdjust?: string }).forcedColorAdjust === "none") {
          adjustNone += 1;
        }
      });
      return { matched: true, adjustNone };
    });

    if (forced.matched && forced.adjustNone >= 3) {
      out.push({
        ruleId: "custom-forced-colors-adjust-none",
        wcag: "1.4.11",
        description: `Under forced-colors: active, ${forced.adjustNone} interactive control(s) use \`forced-color-adjust: none\` — verify High Contrast / forced-colors still expose boundaries and text.`,
        severity: "moderate",
        issueStatus: "warning",
        reproductionSteps: [
          `Open ${page.url()}`,
          "Enable Windows High Contrast or DevTools forced-colors.",
          "Confirm links, buttons, and inputs remain distinguishable.",
        ],
      });
    }
  } catch {
    /* optional */
  } finally {
    try {
      await page.emulateMedia({ forcedColors: "none" });
    } catch {
      /* ignore */
    }
  }

  return out;
}
