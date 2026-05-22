import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { animateBlurReveal } from "../motion/animatePage.js";

/** Wraps route content and runs the global blur-reveal stagger on navigation. */
export function MotionPage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const location = useLocation();

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const tween = animateBlurReveal(root);
    return () => {
      tween?.kill();
    };
  }, [location.pathname, location.key]);

  return (
    <div ref={ref} className="motion-page">
      {children}
    </div>
  );
}
