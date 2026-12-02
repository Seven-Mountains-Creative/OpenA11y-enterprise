import { useRef, type RefObject } from "react";
import { registerMotionKit, gsap, useGSAP } from "./register.js";
import { MOTION, motionEnabled } from "../theme.js";

registerMotionKit();

/**
 * Staggered blur/y reveal for section children (jeffreyjr / yori–style enter depth).
 * Skips entirely when reduced-motion is on.
 */
export function useStaggerReveal(
  deps: unknown[] = [],
  opts?: {
    selector?: string;
    stagger?: number;
    y?: number;
    duration?: number;
    scope?: RefObject<HTMLElement | null>;
  }
) {
  const localRef = useRef<HTMLDivElement>(null);
  const scope = opts?.scope ?? localRef;

  useGSAP(
    () => {
      const root = scope.current;
      if (!root || !motionEnabled()) return;
      const selector = opts?.selector ?? "[data-reveal]";
      const targets = root.querySelectorAll<HTMLElement>(selector);
      if (!targets.length) return;
      gsap.fromTo(
        targets,
        {
          opacity: 0,
          y: opts?.y ?? MOTION.y + 6,
          filter: `blur(${MOTION.blurPx}px)`,
        },
        {
          opacity: 1,
          y: 0,
          filter: "blur(0px)",
          duration: opts?.duration ?? MOTION.duration + 0.08,
          stagger: opts?.stagger ?? 0.06,
          ease: MOTION.ease,
          clearProps: "filter",
        }
      );
    },
    { dependencies: deps, scope, revertOnUpdate: true }
  );

  return scope;
}
