import { useRef, type ReactNode } from "react";
import { registerMotionKit, gsap, useGSAP } from "./register.js";
import { motionEnabled } from "../theme.js";
import { cn } from "../../lib/utils.js";

registerMotionKit();

/**
 * Soft brand spotlight that follows the pointer inside a section.
 * Decorative only (`pointer-events: none` on the glow); content stays solid/readable.
 */
export function SpotlightField({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  useGSAP(
    (_ctx, contextSafe) => {
      const root = rootRef.current;
      const glow = glowRef.current;
      if (!root || !glow || !motionEnabled()) {
        if (glow) glow.style.opacity = "0";
        return;
      }
      if (!window.matchMedia("(pointer: fine)").matches) {
        glow.style.opacity = "0";
        return;
      }

      gsap.set(glow, { opacity: 0 });

      const onMove = contextSafe?.((e: MouseEvent) => {
        const rect = root.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        gsap.to(glow, {
          x: x - 180,
          y: y - 180,
          opacity: 0.55,
          duration: 0.45,
          ease: "power2.out",
        });
      }) as (e: MouseEvent) => void;

      const onLeave = contextSafe?.(() => {
        gsap.to(glow, { opacity: 0, duration: 0.4, ease: "power2.out" });
      }) as () => void;

      root.addEventListener("mousemove", onMove);
      root.addEventListener("mouseleave", onLeave);
      return () => {
        root.removeEventListener("mousemove", onMove);
        root.removeEventListener("mouseleave", onLeave);
      };
    },
    { scope: rootRef }
  );

  return (
    <div ref={rootRef} className={cn("spotlight-field", className)}>
      <div ref={glowRef} className="spotlight-field__glow" aria-hidden />
      <div className="spotlight-field__content">{children}</div>
    </div>
  );
}
