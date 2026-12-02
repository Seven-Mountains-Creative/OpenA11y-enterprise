/** Shared scan pipeline steps for HUD + theater (friendly labels). */
export const SCAN_PHASE_STEPS = [
  { key: "crawl", label: "Find pages" },
  { key: "navigate", label: "Open pages" },
  { key: "viewport", label: "Layouts" },
  { key: "axe", label: "Auto checks" },
  { key: "custom", label: "Deep checks" },
  { key: "reflow", label: "Zoom & flow" },
] as const;

export function scanPhaseStepIndex(phase: string | null | undefined): number {
  if (!phase) return 0;
  const p = phase.toLowerCase();
  const i = SCAN_PHASE_STEPS.findIndex((s) => p.includes(s.key));
  if (i >= 0) return i;
  if (p.includes("init") || p.includes("queue") || p.includes("start")) return 0;
  if (p.includes("discover") || p.includes("sitemap")) return 0;
  if (p.includes("report") || p.includes("complete") || p.includes("evidence") || p.includes("sync")) {
    return SCAN_PHASE_STEPS.length - 1;
  }
  return Math.min(2, SCAN_PHASE_STEPS.length - 1);
}

export function formatScanPhaseLabel(phase: string | null | undefined): string {
  if (!phase) return "starting";
  return phase.replace(/_/g, " ");
}
