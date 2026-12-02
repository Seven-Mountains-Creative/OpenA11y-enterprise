import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "playwright";
import { mapAxeRuleToWcag } from "../axe-mapping.js";
import type { CustomFinding } from "./types.js";
import { runTargetSizeSpacingChecks } from "./target-size-spacing.js";

export const MOBILE_DEEP_VIEWPORT = { name: "mobile-375", width: 375, height: 812 } as const;

const LIGHT_AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * INTERNAL_DEEP: run key axe + target-size heuristics at 375×812 in addition to desktop.
 * Restores the previous viewport afterward.
 */
export async function runMobileViewportPack(page: Page): Promise<CustomFinding[]> {
  const out: CustomFinding[] = [];
  const prev = page.viewportSize();

  try {
    await page.setViewportSize({
      width: MOBILE_DEEP_VIEWPORT.width,
      height: MOBILE_DEEP_VIEWPORT.height,
    });
    await page.waitForTimeout(200);

    try {
      const axe = await new AxeBuilder({ page }).withTags(LIGHT_AXE_TAGS).analyze();
      let n = 0;
      for (const v of axe.violations) {
        for (const node of v.nodes) {
          if (n >= 35) break;
          n += 1;
          out.push({
            ruleId: `custom-mobile-axe-${v.id}`,
            wcag: mapAxeRuleToWcag(v.id) ?? "4.1.2",
            description: `Mobile ${MOBILE_DEEP_VIEWPORT.width}×${MOBILE_DEEP_VIEWPORT.height} axe (${v.id}): ${v.help}`,
            severity:
              v.impact === "critical" || v.impact === "serious"
                ? (v.impact as "critical" | "serious")
                : "moderate",
            selector: node.target.join(" >> "),
            html: node.html?.slice(0, 280),
            issueStatus: "warning",
          });
        }
      }
    } catch {
      /* axe optional */
    }

    const targets = await runTargetSizeSpacingChecks(page);
    for (const t of targets.slice(0, 20)) {
      out.push({
        ...t,
        ruleId: t.ruleId.startsWith("custom-mobile-") ? t.ruleId : `custom-mobile-${t.ruleId.replace(/^custom-/, "")}`,
        description: `[${MOBILE_DEEP_VIEWPORT.name}] ${t.description}`,
      });
    }

    out.push({
      ruleId: "custom-mobile-viewport-pack-summary",
      wcag: "2.5.8",
      description: `Mobile viewport pack ran axe + target-size at ${MOBILE_DEEP_VIEWPORT.width}×${MOBILE_DEEP_VIEWPORT.height} (${out.length} finding row(s) before summary).`,
      severity: "minor",
      issueStatus: "needs_review",
    });
  } finally {
    if (prev) {
      await page.setViewportSize(prev).catch(() => {});
    } else {
      await page.setViewportSize({ width: 1280, height: 720 }).catch(() => {});
    }
  }

  return out;
}
