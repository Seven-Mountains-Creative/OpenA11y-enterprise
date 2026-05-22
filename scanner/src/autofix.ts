import { getRuleById, type ScanIssue } from "@global-wcag/shared";

export interface AutoFixSuggestion {
  issueId: string;
  wcagCriterion: string;
  eligible: boolean;
  rationale: string;
  patchHint?: string;
}

/**
 * Returns guidance only. Applying patches is out of band and must be human-gated.
 */
export function suggestAutoFixes(issues: ScanIssue[]): AutoFixSuggestion[] {
  return issues.map((issue) => {
    const rule = getRuleById(issue.wcagCriterion);
    const eligible =
      rule?.autoFixEligibility === "safe_with_verification" ||
      rule?.autoFixEligibility === "semi_safe_context_required";
    return {
      issueId: issue.id,
      wcagCriterion: issue.wcagCriterion,
      eligible: Boolean(eligible && !issue.thirdParty),
      rationale: rule?.suggestedFixes?.join(" ") ?? "Review Understanding WCAG 2.2.",
      patchHint: rule?.autoFixEligibility === "none" ? undefined : rule?.suggestedFixes[0],
    };
  });
}
