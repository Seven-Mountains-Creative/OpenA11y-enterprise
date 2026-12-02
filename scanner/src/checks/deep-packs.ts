import type { Page } from "playwright";
import { runA11yTreePack } from "./a11y-tree-pack.js";
import { runAlfaChecks } from "./alfa-engine.js";
import { dedupeFindings } from "./dedupe.js";
import { runFormErrorIdentificationChecks } from "./form-error-identification.js";
import { runHtmlCodeSnifferChecks } from "./htmlcs-engine.js";
import { runIbmEqualAccessChecks } from "./ibm-equal-access.js";
import { runInteractionRescanPack } from "./interaction-rescan.js";
import { runInteractionStatesPack } from "./interaction-states.js";
import { runLighthouseA11yChecks } from "./lighthouse-a11y.js";
import { runLiveRegionsStatusChecks } from "./live-regions-status.js";
import { runMediaDeepChecks } from "./media-deep.js";
import { runMobileViewportPack } from "./mobile-viewport-pack.js";
import { runPdfAutomationChecks } from "./pdf-automation.js";
import { runReadingOrderChecks } from "./reading-order.js";
import { runSkipLinkActivationCheck } from "./skip-link-activation.js";
import { runTargetSizeSpacingChecks } from "./target-size-spacing.js";
import { runTextSpacingZoomPack } from "./text-spacing-zoom.js";
import type { CustomFinding } from "./types.js";
import { runVisualContrastOverImages } from "./visual-contrast-images.js";
import { runWcag21GapDetectors } from "./wcag21-gap-detectors.js";

export interface DeepPackProgress {
  (message: string, detail?: Record<string, unknown>): void;
}

/**
 * Heavy INTERNAL_DEEP automation packs. Keep off QUICK / default sales path.
 */
export async function runInternalDeepPacks(
  page: Page,
  onProgress?: DeepPackProgress
): Promise<CustomFinding[]> {
  const chunks: CustomFinding[][] = [];

  const run = async (name: string, fn: () => Promise<CustomFinding[]>) => {
    onProgress?.(`Deep pack: ${name}…`);
    try {
      const findings = await fn();
      onProgress?.(`Deep pack: ${name} done (${findings.length} finding(s)).`, {
        pack: name,
        count: findings.length,
      });
      chunks.push(findings);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      chunks.push([
        {
          ruleId: `deep-pack-error-${name}`,
          wcag: "4.1.2",
          description: `INTERNAL_DEEP pack “${name}” failed: ${msg.slice(0, 240)}`,
          severity: "moderate",
          issueStatus: "warning",
        },
      ]);
    }
  };

  // Engines first (static DOM) — axe already ran; pile distinct engines onto INTERNAL_DEEP
  await run("ibm-equal-access", () => runIbmEqualAccessChecks(page));
  await run("lighthouse-a11y", () => runLighthouseA11yChecks(page));
  await run("alfa-act", () => runAlfaChecks(page));
  await run("htmlcs", () => runHtmlCodeSnifferChecks(page));

  // Screen-reader oriented tree / bypass packs
  await run("a11y-tree", () => runA11yTreePack(page));
  await run("skip-link-activation", () => runSkipLinkActivationCheck(page));

  // Non-mutating detectors
  await run("wcag21-gaps", () => runWcag21GapDetectors(page));
  await run("media-deep", () => runMediaDeepChecks(page));
  await run("pdf-automation", () => runPdfAutomationChecks(page));
  await run("live-regions-status", () => runLiveRegionsStatusChecks(page));
  await run("form-error-identification", () => runFormErrorIdentificationChecks(page));
  await run("target-size-spacing", () => runTargetSizeSpacingChecks(page));
  await run("reading-order", () => runReadingOrderChecks(page));
  await run("visual-contrast-over-images", () => runVisualContrastOverImages(page, 20));
  await run("text-spacing-zoom", () => runTextSpacingZoomPack(page));

  // Mobile pack mutates viewport then restores
  await run("mobile-viewport", () => runMobileViewportPack(page));

  // Interaction packs last — mutate open/closed state
  await run("interaction-states", () => runInteractionStatesPack(page));
  await run("interaction-rescan", () => runInteractionRescanPack(page));

  return dedupeFindings(chunks.flat());
}
