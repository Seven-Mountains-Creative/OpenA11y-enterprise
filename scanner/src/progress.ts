import type { ScanProgressPayload } from "@global-wcag/shared";

export type ScanProgressFn = (payload: ScanProgressPayload) => void;

export function createProgressLogger(onProgress?: ScanProgressFn): ScanProgressFn {
  return (payload) => {
    onProgress?.(payload);
    if (process.env.DEBUG_SCAN) {
      console.log(`[scan ${payload.phase}] ${payload.message}`);
    }
  };
}
