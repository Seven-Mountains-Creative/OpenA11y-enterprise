/** Plain-language severity for sales and non-technical surfaces. */

export type SeverityKey = "critical" | "serious" | "moderate" | "minor";

export const SEVERITY_PLAIN: Record<
  SeverityKey,
  { short: string; visitor: string; badgeClass: string }
> = {
  critical: {
    short: "Blocks many visitors",
    visitor: "Likely stops people from completing a key task.",
    badgeClass: "impact-badge impact-badge--critical",
  },
  serious: {
    short: "Hard for many visitors",
    visitor: "Makes important tasks slow, confusing, or unreliable.",
    badgeClass: "impact-badge impact-badge--serious",
  },
  moderate: {
    short: "Gets in the way",
    visitor: "Adds friction that some visitors will notice and struggle with.",
    badgeClass: "impact-badge impact-badge--moderate",
  },
  minor: {
    short: "Small friction",
    visitor: "Lower urgency, but still worth fixing for polish and consistency.",
    badgeClass: "impact-badge impact-badge--minor",
  },
};

export function severityPlain(impact: string): (typeof SEVERITY_PLAIN)[SeverityKey] {
  if (impact in SEVERITY_PLAIN) return SEVERITY_PLAIN[impact as SeverityKey];
  return SEVERITY_PLAIN.moderate;
}

export function impactBadgeClass(impact: string): string {
  return severityPlain(impact).badgeClass;
}
