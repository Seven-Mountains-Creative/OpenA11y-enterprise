import { useRef } from "react";
import { registerMotionKit, gsap, useGSAP } from "./register.js";
import { motionEnabled } from "../theme.js";
import { cn } from "../../lib/utils.js";

registerMotionKit();

/** Animated numeric score reveal for real scan health scores. */
export function CountUp({
  value,
  className,
  duration = 1.15,
}: {
  value: number | null | undefined;
  className?: string;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const display = value == null || Number.isNaN(value) ? null : Math.round(value);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el || display == null) return;
      if (!motionEnabled()) {
        el.textContent = String(display);
        return;
      }
      const state = { n: 0 };
      gsap.to(state, {
        n: display,
        duration,
        ease: "power2.out",
        onUpdate: () => {
          el.textContent = String(Math.round(state.n));
        },
      });
    },
    { dependencies: [display, duration] }
  );

  return (
    <span ref={ref} className={cn("count-up", className)}>
      {display == null ? "—" : motionEnabled() ? "0" : display}
    </span>
  );
}
