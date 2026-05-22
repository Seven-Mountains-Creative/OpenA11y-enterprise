import type { AccessibilityCheckModule } from "../types.js";
import { runAriaLiveHiddenChecks } from "../aria-live-hidden.js";
import { runDocumentMetaChecks } from "../document-meta.js";
import { runFieldsetChecks } from "../fieldsets.js";
import { runFrameEmbedChecks } from "../frames-embeds.js";
import { runFormInputChecks } from "../forms-inputs.js";
import { runImageMediaChecks } from "../images-media.js";
import { runLandmarkHeadingChecks } from "../landmarks-headings.js";
import { runLinkControlChecks } from "../links-controls.js";
import { runRobustDomChecks } from "../robust-dom.js";
import { runSvgInlineChecks } from "../svg-inline.js";
import { runTableListChecks } from "../tables-lists.js";
import { runTimeMotionMediaChecks } from "../time-motion-media.js";

/**
 * Core heuristic checks shipped with the scanner. To add a new built-in check:
 * 1. Add `your-check.ts` alongside these imports (same folder as legacy files).
 * 2. Append one entry below.
 */
export const BUILTIN_CHECKS: AccessibilityCheckModule[] = [
  {
    id: "document-meta",
    name: "Document meta (lang, title, viewport)",
    wcagCriteria: ["3.1.1", "2.4.2", "1.3.4"],
    tags: ["html", "meta"],
    run: runDocumentMetaChecks,
  },
  {
    id: "landmarks-headings",
    name: "Landmarks, skip link, heading outline",
    wcagCriteria: ["2.4.1", "1.3.1"],
    tags: ["structure", "headings"],
    run: runLandmarkHeadingChecks,
  },
  {
    id: "images-media",
    name: "Images and media heuristics",
    wcagCriteria: ["1.1.1", "1.4.2"],
    tags: ["images", "media"],
    run: runImageMediaChecks,
  },
  {
    id: "frames-embeds",
    name: "Frames and embeds",
    wcagCriteria: ["4.1.2"],
    tags: ["embeds"],
    run: runFrameEmbedChecks,
  },
  {
    id: "links-controls",
    name: "Links and controls",
    wcagCriteria: ["2.4.4", "4.1.2"],
    tags: ["links", "keyboard"],
    run: runLinkControlChecks,
  },
  {
    id: "forms-inputs",
    name: "Forms and inputs",
    wcagCriteria: ["3.3.2", "4.1.2", "2.4.3"],
    tags: ["forms"],
    run: runFormInputChecks,
  },
  {
    id: "fieldsets",
    name: "Fieldsets and legends",
    wcagCriteria: ["1.3.1"],
    tags: ["forms"],
    run: runFieldsetChecks,
  },
  {
    id: "tables-lists",
    name: "Tables and lists",
    wcagCriteria: ["1.3.1"],
    tags: ["structure"],
    run: runTableListChecks,
  },
  {
    id: "time-motion-media",
    name: "Time-based and motion media",
    wcagCriteria: ["1.4.2", "2.2.2"],
    tags: ["media", "motion"],
    run: runTimeMotionMediaChecks,
  },
  {
    id: "robust-dom",
    name: "Robust DOM (duplicate IDs)",
    wcagCriteria: ["4.1.2"],
    tags: ["html"],
    run: runRobustDomChecks,
  },
  {
    id: "svg-inline",
    name: "Inline SVG text alternatives",
    wcagCriteria: ["1.1.1"],
    tags: ["images", "svg"],
    run: runSvgInlineChecks,
  },
  {
    id: "aria-live-hidden",
    name: "ARIA live regions and aria-hidden",
    wcagCriteria: ["4.1.2", "4.1.3"],
    tags: ["aria"],
    run: runAriaLiveHiddenChecks,
  },
];
