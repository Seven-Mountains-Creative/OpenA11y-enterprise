import { WCAG22_RULES, type Principle, type WcagLevel } from "@global-wcag/shared";
import type { CustomFinding } from "./types.js";

export type WcagConformanceScope = "A+AA" | "A+AA+AAA";

function levelIncluded(level: WcagLevel, scope: WcagConformanceScope): boolean {
  if (level === "removed") return false;
  if (scope === "A+AA+AAA") return true;
  return level === "A" || level === "AA";
}

const PRINCIPLE_ANCHOR: Record<Principle, string> = {
  Perceivable: "1.1.1",
  Operable: "2.1.1",
  Understandable: "3.1.1",
  Robust: "4.1.2",
};

const MAX_DESC = 12_000;

/**
 * Four `manual_template` rows — one per WCAG principle — listing every success criterion
 * in scope so auditors see full 2.2 coverage expectations for the URL.
 */
export function buildPrincipleCoverageChecklists(scope: WcagConformanceScope): CustomFinding[] {
  const principles: Principle[] = ["Perceivable", "Operable", "Understandable", "Robust"];
  return principles.map((principle) => {
    const lines = WCAG22_RULES.filter(
      (r) => r.principle === principle && levelIncluded(r.level, scope)
    ).map((r) => `${r.id} (${r.level}) — ${r.name}: ${r.officialSummary}`);

    let body = lines.join("\n");
    if (body.length > MAX_DESC) {
      body = `${body.slice(0, MAX_DESC)}\n…(truncated; see full WCAG 2.2 spec for complete text.)`;
    }

    return {
      ruleId: `wcag22-principle-checklist-${principle.toLowerCase()}`,
      wcag: PRINCIPLE_ANCHOR[principle],
      description: `WCAG 2.2 ${principle} — full ${scope} success criterion checklist for this page (automated tools cannot prove conformance; capture evidence per criterion).\n\n${body}`,
      severity: "moderate",
      scanSource: "manual_template",
      issueStatus: "needs_review",
      reproductionSteps: [
        `On this URL, review every ${principle} success criterion listed below (${scope}) using a representative browser and assistive technology where applicable.`,
        "Record pass, fail, or not applicable for each criterion with dated evidence (screenshots, video, AT logs).",
        "Use Understanding WCAG 2.2 and documented techniques for any criterion the scanner cannot fully automate.",
      ],
    };
  });
}

const NEW22_STEPS: Partial<Record<string, string[]>> = {
  "2.4.11": [
    "Tab through all interactive components with keyboard.",
    "Note sticky headers, toasts, modals, and non-modal layers overlapping focused elements.",
  ],
  "2.4.12": [
    "With keyboard focus on each component, verify no part is hidden by sticky headers, footers, or non-modal panels.",
  ],
  "2.4.13": [
    "Verify the entire focus ring and control remain visible (not clipped or covered) when focused.",
  ],
  "2.5.7": [
    "Identify any drag operations (sliders, reorder lists, map panning).",
    "Confirm an equivalent single-pointer path exists unless dragging is essential.",
  ],
  "2.5.8": [
    "Measure interactive targets (or spacing exceptions) for at least 24×24 CSS pixels.",
  ],
  "3.2.6": [
    "Locate repeated help entry points (contact, chat, FAQ) across templates.",
    "Confirm they appear in a consistent relative order unless the user changes layout.",
  ],
  "3.3.7": [
    "Walk multi-step forms: fields that repeat earlier answers should auto-fill or allow selection unless re-entry is essential.",
  ],
  "3.3.8": [
    "Review authentication steps for cognitive function tests; confirm allowed alternatives per Understanding 3.3.8.",
  ],
  "3.3.9": [
    "Stricter authentication review (Enhanced) — confirm no unnecessary cognitive tests beyond 3.3.8 allowances.",
  ],
};

/**
 * One `manual_template` per WCAG 2.2 “new” criterion in scope (from registry `isWcag22New`).
 */
export function buildWcag22NewCriterionStubs(scope: WcagConformanceScope): CustomFinding[] {
  return WCAG22_RULES.filter((r) => r.isWcag22New && levelIncluded(r.level, scope)).map((r) => {
    const steps = NEW22_STEPS[r.id] ?? [
      `Read Understanding WCAG 2.2 for ${r.id} and map findings to this page or flow.`,
      "Capture screenshots, video, or assistive technology notes as evidence.",
    ];
    return {
      ruleId: `manual-wcag22-new-${r.id}`,
      wcag: r.id,
      description: `${r.name} (${r.level}, WCAG 2.2): ${r.officialSummary}\n\nAutomated scans cannot prove this criterion; complete manual / assisted verification.`,
      severity: r.level === "AAA" ? ("minor" as const) : ("moderate" as const),
      scanSource: "manual_template" as const,
      issueStatus: "needs_review" as const,
      reproductionSteps: steps,
    };
  });
}
