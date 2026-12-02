/**
 * Ambient background motion — default ON for the branded dashboard experience.
 * Users can opt out via the sidebar; `prefers-reduced-motion` always forces static.
 * Active scans still auto-boost canvas energy via `dataset.scanActive` (AnimatedCanvas).
 */
export const AMBIENT_MOTION_KEY = "opena11y.ambientMotion";

/** Default ON when unset; explicit `"0"` is the only stored off. */
export function readAmbientMotionPreference(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const v = window.localStorage.getItem(AMBIENT_MOTION_KEY);
    if (v === null) return true;
    return v === "1";
  } catch {
    return true;
  }
}

export function writeAmbientMotionPreference(on: boolean): void {
  try {
    window.localStorage.setItem(AMBIENT_MOTION_KEY, on ? "1" : "0");
  } catch {
    /* ignore quota / private mode */
  }
  document.documentElement.dataset.ambientMotion = on ? "on" : "off";
  window.dispatchEvent(new Event("opena11y:ambient-motion"));
}

export function syncAmbientMotionDom(on: boolean): void {
  document.documentElement.dataset.ambientMotion = on ? "on" : "off";
}
