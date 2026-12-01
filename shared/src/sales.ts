/** Sales portal presets, opportunity statuses, and evidence-based recommendation categories. */

export const SCAN_PRESETS = ["QUICK", "STANDARD_SALES", "COMPREHENSIVE", "CUSTOM"] as const;
export type ScanPresetId = (typeof SCAN_PRESETS)[number];

export const SCAN_PRESET_META: Record<
  ScanPresetId,
  { label: string; description: string; maxPages: number; crawlSite: boolean; customOnly?: boolean }
> = {
  QUICK: {
    label: "Quick Scan",
    description: "Fast triage — sitemap sample up to ~10 pages.",
    maxPages: 10,
    crawlSite: true,
  },
  STANDARD_SALES: {
    label: "Standard Sales Audit",
    description: "Representative sample up to ~50 pages for prospect conversations.",
    maxPages: 50,
    crawlSite: true,
  },
  COMPREHENSIVE: {
    label: "Comprehensive Audit",
    description: "Broader crawl up to ~150 pages (still not a conformance certificate).",
    maxPages: 150,
    crawlSite: true,
  },
  CUSTOM: {
    label: "Custom",
    description: "Admin/dev-configured depth and options.",
    maxPages: 150,
    crawlSite: true,
    customOnly: true,
  },
};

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
