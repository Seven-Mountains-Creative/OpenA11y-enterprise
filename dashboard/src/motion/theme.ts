/** Shared motion tokens — blur reveal is the default across the dashboard. */
export const MOTION = {
  blurPx: 4,
  y: 8,
  duration: 0.35,
  stagger: 0.03,
  ease: "power2.out" as const,
  wordStagger: 0.028,
} as const;

export function motionEnabled(): boolean {
  if (typeof window === "undefined") return true;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
