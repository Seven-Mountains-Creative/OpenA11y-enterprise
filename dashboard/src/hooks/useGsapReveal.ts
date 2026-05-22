import { useLayoutEffect, type RefObject } from "react";
import { animateBlurReveal } from "../motion/animatePage.js";
import { MOTION } from "../motion/theme.js";

/** Re-run blur-reveal when deps change (e.g. scan report loaded). */
export function useGsapReveal(
  ref: RefObject<HTMLElement | null>,
  deps: unknown[] = [],
  opts?: { selector?: string; stagger?: number }
) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tween = animateBlurReveal(el, {
      selector: opts?.selector ?? "[data-reveal], .card, .callout, h3, .issue-card",
      stagger: opts?.stagger ?? MOTION.stagger,
    });
    return () => {
      tween?.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
