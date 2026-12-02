/** Monitoring + remediation enums mirrored by Prisma. */

/** In-flight ScanJob statuses — block another run-now for the same website. */
export const IN_FLIGHT_SCAN_STATUSES = ["QUEUED", "ACTIVE"] as const;
export type InFlightScanStatus = (typeof IN_FLIGHT_SCAN_STATUSES)[number];

export function isInFlightScanStatus(status: string): status is InFlightScanStatus {
  return (IN_FLIGHT_SCAN_STATUSES as readonly string[]).includes(status);
}

/**
 * Only QUEUED jobs may be cancelled from Monitoring.
 * ACTIVE jobs are already picked up by a worker; marking CANCELLED mid-run is not supported here.
 */
export function canCancelScanJob(status: string): boolean {
  return status === "QUEUED";
}

export function inFlightScanLabel(status: InFlightScanStatus): string {
  return status === "ACTIVE" ? "Scanning…" : "Queued";
}

export const SCAN_FREQUENCIES = [
  "MANUAL",
  "DAILY",
  "WEEKLY",
  "BIWEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "CUSTOM",
] as const;

export type ScanFrequencyId = (typeof SCAN_FREQUENCIES)[number];

export const FINDING_WORKFLOW_STATUSES = [
  "OPEN",
  "IN_REVIEW",
  "ASSIGNED",
  "REMEDIATION_IN_PROGRESS",
  "PENDING_VERIFICATION",
  "RESOLVED",
  "ACCEPTED_EXCEPTION",
  "FALSE_POSITIVE",
] as const;

export type FindingWorkflowStatusId = (typeof FINDING_WORKFLOW_STATUSES)[number];

export const FINDING_STATUS_LABELS: Record<FindingWorkflowStatusId, string> = {
  OPEN: "Open",
  IN_REVIEW: "In review",
  ASSIGNED: "Assigned",
  REMEDIATION_IN_PROGRESS: "Remediation in progress",
  PENDING_VERIFICATION: "Pending verification",
  RESOLVED: "Resolved",
  ACCEPTED_EXCEPTION: "Accepted exception",
  FALSE_POSITIVE: "False positive",
};

export const STATUSES_REQUIRING_REASON: FindingWorkflowStatusId[] = [
  "ACCEPTED_EXCEPTION",
  "FALSE_POSITIVE",
];

/** Approximate interval helpers for next-run scheduling (minutes). */
export function frequencyIntervalMinutes(freq: ScanFrequencyId): number | null {
  switch (freq) {
    case "DAILY":
      return 24 * 60;
    case "WEEKLY":
      return 7 * 24 * 60;
    case "BIWEEKLY":
      return 14 * 24 * 60;
    case "MONTHLY":
      return 30 * 24 * 60;
    case "QUARTERLY":
      return 90 * 24 * 60;
    case "CUSTOM":
    case "MANUAL":
      return null;
    default:
      return null;
  }
}

/** Spread load: add randomized offset in [0, maxOffsetMinutes]. */
export function nextRunWithOffset(
  from: Date,
  intervalMinutes: number,
  maxOffsetMinutes: number,
  random = Math.random
): Date {
  const offset = Math.floor(random() * Math.max(0, maxOffsetMinutes));
  return new Date(from.getTime() + (intervalMinutes + offset) * 60_000);
}
