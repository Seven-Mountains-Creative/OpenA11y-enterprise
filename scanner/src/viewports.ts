import type { ScanViewport } from "@global-wcag/shared";

export const DEFAULT_VIEWPORTS: ScanViewport[] = [
  { name: "desktop", width: 1280, height: 720 },
  { name: "tablet", width: 834, height: 1112 },
  { name: "mobile", width: 390, height: 844 },
];

export const REFLOW_VIEWPORT: ScanViewport = {
  name: "reflow-320",
  width: 320,
  height: 568,
};
