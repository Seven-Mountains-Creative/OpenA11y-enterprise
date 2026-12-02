import type { ScanReport } from "./types.js";
import { actionableIssues } from "./scoring.js";
import {
  SERVICE_CATEGORY_LABELS,
  type ServiceCategory,
  type ServiceRecommendation,
} from "./sales.js";

const CRITERION_TO_CATEGORY: Record<string, ServiceCategory> = {
  "1.1.1": "images_media",
  "1.2.1": "images_media",
  "1.2.2": "images_media",
  "1.2.3": "images_media",
  "1.2.5": "images_media",
  "1.3.1": "structure_landmarks",
  "1.3.2": "structure_landmarks",
  "1.4.3": "color_contrast",
  "1.4.4": "color_contrast",
  "1.4.11": "color_contrast",
  "2.1.1": "keyboard_focus",
  "2.1.2": "keyboard_focus",
  "2.4.1": "structure_landmarks",
  "2.4.3": "keyboard_focus",
  "2.4.7": "keyboard_focus",
  "2.4.11": "keyboard_focus",
  "3.3.1": "forms_labels",
  "3.3.2": "forms_labels",
  "3.3.3": "forms_labels",
  "4.1.2": "dynamic_aria",
  "4.1.3": "dynamic_aria",
};

/**
 * Map scan findings to service recommendation categories.
 * Evidence-based only — no lawsuit probabilities or scare claims.
 */
export function recommendationsFromReport(report: ScanReport): ServiceRecommendation[] {
  const actionable = actionableIssues(report);
  const buckets = new Map<ServiceCategory, { criteria: Set<string>; count: number }>();

  for (const issue of actionable) {
    const ruleId = (issue.customRuleId || "").toLowerCase();
    const cat: ServiceCategory =
      ruleId.includes("pdf")
        ? "documents_pdf"
        : issue.thirdParty === true
          ? "process_manual_review"
          : (CRITERION_TO_CATEGORY[issue.wcagCriterion] ?? "process_manual_review");
    const row = buckets.get(cat) ?? { criteria: new Set<string>(), count: 0 };
    row.criteria.add(issue.wcagCriterion);
    row.count += 1;
    buckets.set(cat, row);
  }

  // Always surface manual/process review when scan completed — automated coverage is partial.
  if (!buckets.has("process_manual_review")) {
    buckets.set("process_manual_review", { criteria: new Set(), count: 0 });
  }

  const out: ServiceRecommendation[] = [];
  for (const [category, data] of buckets) {
    out.push({
      category,
      label: SERVICE_CATEGORY_LABELS[category],
      rationale:
        data.count > 0
          ? `Automated/heuristic findings (${data.count}) touch related WCAG criteria. Use as a scoping hint for remediation conversations — not a severity score for legal risk.`
          : "Automated checks do not cover complete processes or all WCAG criteria. Budget assisted/manual review for journeys that matter to the prospect.",
      relatedCriteria: [...data.criteria].sort(),
      findingCount: data.count,
    });
  }

  return out.sort((a, b) => b.findingCount - a.findingCount);
}
