/** Shared motion tokens — blur reveal is the default across the dashboard. */
export const MOTION = {
  blurPx: 10,
  y: 14,
  duration: 0.48,
  stagger: 0.045,
  ease: "power2.out" as const,
  wordStagger: 0.038,
} as const;

export function motionEnabled(): boolean {
  if (typeof window === "undefined") return true;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
