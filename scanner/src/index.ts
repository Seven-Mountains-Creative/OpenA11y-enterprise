/** Library entry — used by API/worker without binding the legacy HTTP server. */
export { runScan, type ScanOptions } from "./scan-runner.js";
export { runScanOptionsFromBody } from "./scan-request.js";
export { suggestAutoFixes } from "./autofix.js";
export {
  assertSafeScanUrl,
  assertSafeScanUrlWithRedirects,
  validateScanTargetUrl,
  SsrfBlockedError,
  isBlockedHostname,
  isBlockedIp,
  isBlockedIpv4,
  isBlockedIpv6,
} from "./ssrf.js";
export { DEFAULT_VIEWPORTS, REFLOW_VIEWPORT } from "./viewports.js";
export {
  buildSrPreviewPayload,
  captureSrPreview,
  normalizeAriaSnapshotYaml,
  normalizeCdpAxTree,
  sampleCdpAxNodesForStorage,
  srPreviewFromStoredEvidence,
  SR_PREVIEW_DISCLAIMER,
  SR_PREVIEW_MAX_NODES,
  type CaptureSrPreviewOptions,
  type SrPreviewAnnouncement,
  type SrPreviewNode,
  type SrPreviewOutlineItem,
  type SrPreviewResult,
} from "./sr-preview.js";
