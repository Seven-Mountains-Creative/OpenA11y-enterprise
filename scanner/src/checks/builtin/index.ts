import type { AccessibilityCheckModule } from "../types.js";
import { runAccessibleNameChecks } from "../accessible-names.js";
import { runAriaLiveHiddenChecks } from "../aria-live-hidden.js";
import { runAriaReferenceChecks } from "../aria-references.js";
import { runDocumentMetaChecks } from "../document-meta.js";
import { runFieldsetChecks } from "../fieldsets.js";
import { runDocumentsPdfChecks } from "../documents-pdf.js";
import { runFormsExtraChecks } from "../forms-extra.js";
import { runFrameEmbedChecks } from "../frames-embeds.js";
import { runFormInputChecks } from "../forms-inputs.js";
import { runImageMediaChecks } from "../images-media.js";
import { runImagesExtraChecks } from "../images-extra.js";
import { runInteractionExtraChecks } from "../interaction-extras.js";
import { runKeyboardAccessChecks } from "../keyboard-access.js";
import { runKeyboardSmokeChecks } from "../keyboard-smoke.js";
import { runLandmarkHeadingChecks } from "../landmarks-headings.js";
import { runLinkControlChecks } from "../links-controls.js";
import { runLinkPurposeChecks } from "../link-purpose.js";
import { runMediaPreferenceChecks } from "../media-preferences.js";
import { runRobustDomChecks } from "../robust-dom.js";
import { runSkipAndAnchorChecks } from "../skip-and-anchors.js";
import { runStructureLandmarkChecks } from "../structure-landmarks.js";
import { runSvgInlineChecks } from "../svg-inline.js";
import { runTableListChecks } from "../tables-lists.js";
import { runTablesExtraChecks } from "../tables-extra.js";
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
    wcagCriteria: ["3.1.1", "2.4.2", "1.4.4"],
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
  {
    id: "keyboard-access",
    name: "Keyboard access heuristics (positive tabindex, scripted hash links)",
    wcagCriteria: ["2.4.3", "2.1.1"],
    tags: ["keyboard", "focus"],
    run: runKeyboardAccessChecks,
  },
  {
    id: "keyboard-smoke",
    name: "Keyboard Tab smoke (focus movement, visibility, modal trap hints)",
    wcagCriteria: ["2.1.1", "2.4.7", "2.1.2"],
    tags: ["keyboard", "focus"],
    run: runKeyboardSmokeChecks,
  },
  {
    id: "media-preferences",
    name: "prefers-reduced-motion / forced-colors heuristics",
    wcagCriteria: ["2.3.3", "1.4.11"],
    tags: ["motion", "contrast"],
    run: runMediaPreferenceChecks,
  },
  {
    id: "documents-pdf",
    name: "Same-origin PDF link inventory (manual/PDF tool required)",
    wcagCriteria: ["1.1.1"],
    tags: ["documents", "pdf"],
    run: runDocumentsPdfChecks,
  },
  {
    id: "accessible-names",
    name: "WAVE-class accessible names (empty controls, title-only, SVG controls, duplicate adjacent)",
    wcagCriteria: ["2.4.4", "4.1.2", "3.3.2"],
    tags: ["names", "wave"],
    run: runAccessibleNameChecks,
  },
  {
    id: "link-purpose",
    name: "WAVE-class link purpose (suspicious text, same-text URLs, redundant, office docs)",
    wcagCriteria: ["2.4.4", "1.1.1"],
    tags: ["links", "wave"],
    run: runLinkPurposeChecks,
  },
  {
    id: "skip-and-anchors",
    name: "Broken skip / same-page fragment targets",
    wcagCriteria: ["2.4.1", "2.1.1"],
    tags: ["navigation", "wave"],
    run: runSkipAndAnchorChecks,
  },
  {
    id: "structure-landmarks",
    name: "Empty/skipped headings, main/banner/contentinfo, lang validity, html role",
    wcagCriteria: ["1.3.1", "3.1.1", "2.4.6"],
    tags: ["structure", "wave"],
    run: runStructureLandmarkChecks,
  },
  {
    id: "forms-extra",
    name: "Multiple/empty/orphaned labels, radio groups without fieldset, select labels",
    wcagCriteria: ["1.3.1", "3.3.2"],
    tags: ["forms", "wave"],
    run: runFormsExtraChecks,
  },
  {
    id: "aria-references",
    name: "Broken ARIA idrefs, invalid ARIA tokens, aria-hidden on focusable, empty menus",
    wcagCriteria: ["4.1.2"],
    tags: ["aria", "wave"],
    run: runAriaReferenceChecks,
  },
  {
    id: "images-extra",
    name: "Suspicious/redundant/duplicate alt, linked/image-button alts, content-sized empty alt",
    wcagCriteria: ["1.1.1"],
    tags: ["images", "wave"],
    run: runImagesExtraChecks,
  },
  {
    id: "tables-extra",
    name: "Empty th, layout tables, complex table scope, possible lists",
    wcagCriteria: ["1.3.1"],
    tags: ["tables", "wave"],
    run: runTablesExtraChecks,
  },
  {
    id: "interaction-extras",
    name: "Autofocus, accesskeys, mouse-only handlers, embed fallbacks, audio tracks, jump menus",
    wcagCriteria: ["2.4.3", "2.1.1", "1.1.1", "1.2.1", "3.2.2"],
    tags: ["keyboard", "media", "wave"],
    run: runInteractionExtraChecks,
  },
];
