/** Sales portal presets, opportunity statuses, and evidence-based recommendation categories. */

export const SCAN_PRESETS = [
  "QUICK",
  "STANDARD_SALES",
  "COMPREHENSIVE",
  "INTERNAL_DEEP",
  "CUSTOM",
] as const;
export type ScanPresetId = (typeof SCAN_PRESETS)[number];

export const SCAN_PRESET_META: Record<
  ScanPresetId,
  {
    label: string;
    description: string;
    maxPages: number;
    crawlSite: boolean;
    /** Sales UI/API custom depth — Development Team / Admin only. */
    customOnly?: boolean;
    /** Thorough internal audit suite — Development Team / Admin only; never the sales default. */
    internalOnly?: boolean;
  }
> = {
  QUICK: {
    label: "Quick Scan",
    description: "Sales demo path — home + up to 4 high-value pages (5 max).",
    maxPages: 5,
    crawlSite: true,
  },
  STANDARD_SALES: {
    label: "Standard Sales Audit",
    description: "Deeper sample up to ~50 pages when an explicit mid-depth audit is requested.",
    maxPages: 50,
    crawlSite: true,
  },
  COMPREHENSIVE: {
    label: "Comprehensive Audit",
    description:
      "Heavier sales/API crawl up to ~150 pages with richer template sampling — still not the internal deep suite. Not the sales demo default.",
    maxPages: 150,
    crawlSite: true,
  },
  INTERNAL_DEEP: {
    label: "Internal Deep Audit",
    description:
      "Thorough automated internal suite for full city/org sites: up to ~350 pages, in-page link follow, axe best-practice, IBM + Lighthouse + Alfa ACT + HTML_CodeSniffer engines, a11y-tree / skip-link activation, interaction states/re-scan, PDF byte triage, contrast-over-image, media-deep, text-spacing/zoom, target-size, live regions, form errors, reading-order, mobile 375 pack, coverage gaps. Never the sales portal default.",
    maxPages: 350,
    crawlSite: true,
    internalOnly: true,
  },
  CUSTOM: {
    label: "Custom",
    description: "Admin/dev-configured depth and options (can exceed the sales 5-page demo cap; hard cap 500).",
    maxPages: 350,
    crawlSite: true,
    customOnly: true,
  },
};

/** Hard page budget for the default sales portal/API path (QUICK). */
export const SALES_DEMO_MAX_PAGES = SCAN_PRESET_META.QUICK.maxPages;

/** True when the preset is the internal thorough suite (not sales demo). */
export function isInternalDeepPreset(preset: ScanPresetId): boolean {
  return preset === "INTERNAL_DEEP";
}

export const ACCESSIBILITY_STANDARDS = ["WCAG22_A", "WCAG22_AA", "WCAG22_AAA"] as const;
export type AccessibilityStandard = (typeof ACCESSIBILITY_STANDARDS)[number];

export const OPPORTUNITY_STATUSES = [
  "NEW_PROSPECT",
  "SCAN_SCHEDULED",
  "SCAN_COMPLETE",
  "REPORT_SENT",
  "DISCOVERY_CALL",
  "PROPOSAL_SENT",
  "NEGOTIATION",
  "WON",
  "LOST",
  "FOLLOW_UP",
] as const;

export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];

export const OPPORTUNITY_STATUS_LABELS: Record<OpportunityStatus, string> = {
  NEW_PROSPECT: "New prospect",
  SCAN_SCHEDULED: "Scan scheduled",
  SCAN_COMPLETE: "Scan complete",
  REPORT_SENT: "Report sent",
  DISCOVERY_CALL: "Discovery call",
  PROPOSAL_SENT: "Proposal sent",
  NEGOTIATION: "Negotiation",
  WON: "Won",
  LOST: "Lost",
  FOLLOW_UP: "Follow-up",
};

/** Service recommendation categories derived from finding patterns — not legal advice. */
export const SERVICE_CATEGORIES = [
  "keyboard_focus",
  "forms_labels",
  "images_media",
  "structure_landmarks",
  "color_contrast",
  "dynamic_aria",
  "documents_pdf",
  "process_manual_review",
] as const;

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const SERVICE_CATEGORY_LABELS: Record<ServiceCategory, string> = {
  keyboard_focus: "Keyboard access & focus visibility",
  forms_labels: "Forms, labels & error messaging",
  images_media: "Images, media & alternatives",
  structure_landmarks: "Page structure & landmarks",
  color_contrast: "Color contrast & visual presentation",
  dynamic_aria: "Dynamic content & ARIA patterns",
  documents_pdf: "Documents / non-HTML content (manual)",
  process_manual_review: "Complete processes & assisted review",
};

export interface ServiceRecommendation {
  category: ServiceCategory;
  label: string;
  rationale: string;
  relatedCriteria: string[];
  findingCount: number;
}
