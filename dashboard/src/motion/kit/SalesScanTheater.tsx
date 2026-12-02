import { useRef, type ReactNode } from "react";
import { OrbitRim } from "../../components/effects/OrbitRim.js";
import { registerMotionKit, gsap, useGSAP } from "./register.js";
import { motionEnabled } from "../theme.js";
import { cn } from "../../lib/utils.js";

registerMotionKit();

/**
 * Scan-running theater chrome: perimeter orbit rim around solid panels.
 * Does not intercept pointer events on children.
 */
export function SalesScanTheater({
  active,
  children,
  className,
}: {
  active: boolean;
  children: ReactNode;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || !motionEnabled() || !active) return;
      const orbit = root.querySelector(".orbit-rim");
      const ticks = root.querySelectorAll(".sales-theater__tick");
      if (orbit) {
        /* Soft entrance only — CSS stroke-dashoffset owns the perimeter motion */
        gsap.fromTo(
          orbit,
          { autoAlpha: 0.4 },
          {
            autoAlpha: 1,
            duration: 0.55,
            ease: "power2.out",
          }
        );
      }
      if (ticks.length) {
        gsap.to(ticks, {
          opacity: 1,
          stagger: { each: 0.12, repeat: -1, yoyo: true },
          duration: 0.55,
          ease: "sine.inOut",
        });
      }
    },
    { dependencies: [active], scope: rootRef, revertOnUpdate: true }
  );

  return (
    <div
      ref={rootRef}
      className={cn("sales-theater", active && "sales-theater--active", className)}
      data-active={active ? "true" : "false"}
    >
      {active ? (
        <div className="sales-theater__chrome" aria-hidden>
          <OrbitRim className="sales-theater__orbit" />
          <div className="sales-theater__ticks">
            <span className="sales-theater__tick sales-theater__tick--n" />
            <span className="sales-theater__tick sales-theater__tick--e" />
            <span className="sales-theater__tick sales-theater__tick--s" />
            <span className="sales-theater__tick sales-theater__tick--w" />
          </div>
        </div>
      ) : null}
      <div className="sales-theater__body">{children}</div>
    </div>
  );
}
