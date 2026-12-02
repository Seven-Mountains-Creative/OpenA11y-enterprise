import { forwardRef, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { registerMotionKit, gsap, useGSAP } from "./register.js";
import { motionEnabled } from "../theme.js";
import { Button } from "../../components/ui/Button.js";
import { cn } from "../../lib/utils.js";

registerMotionKit();

type MagneticButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: "primary" | "secondary" | "accent" | "ghost" | "danger";
  className?: string;
  /** Magnetic pull strength in px (default 10). */
  strength?: number;
};

/**
 * Primary CTA with subtle magnetic pull toward the pointer (desktop fine pointers only).
 * Falls back to a normal Button under reduced-motion / coarse pointers.
 */
export const MagneticButton = forwardRef<HTMLButtonElement, MagneticButtonProps>(
  function MagneticButton(
    { children, className, strength = 10, variant = "accent", onClick, type = "button", ...rest },
    forwardedRef
  ) {
    const wrapRef = useRef<HTMLSpanElement>(null);
    const btnRef = useRef<HTMLButtonElement | null>(null);

    useGSAP(
      (_ctx, contextSafe) => {
        const wrap = wrapRef.current;
        const btn = btnRef.current;
        if (!wrap || !btn || !motionEnabled()) return;
        if (!window.matchMedia("(pointer: fine)").matches) return;

        const onMove = contextSafe?.((e: MouseEvent) => {
          const rect = wrap.getBoundingClientRect();
          const x = e.clientX - rect.left - rect.width / 2;
          const y = e.clientY - rect.top - rect.height / 2;
          gsap.to(btn, {
            x: (x / rect.width) * strength,
            y: (y / rect.height) * strength,
            duration: 0.35,
            ease: "power2.out",
          });
        }) as (e: MouseEvent) => void;

        const onLeave = contextSafe?.(() => {
          gsap.to(btn, { x: 0, y: 0, duration: 0.5, ease: "elastic.out(1, 0.45)" });
        }) as () => void;

        wrap.addEventListener("mousemove", onMove);
        wrap.addEventListener("mouseleave", onLeave);
        return () => {
          wrap.removeEventListener("mousemove", onMove);
          wrap.removeEventListener("mouseleave", onLeave);
        };
      },
      { dependencies: [strength], scope: wrapRef }
    );

    return (
      <span ref={wrapRef} className={cn("magnetic-wrap", className)}>
        <Button
          ref={(node) => {
            btnRef.current = node;
            if (typeof forwardedRef === "function") forwardedRef(node);
            else if (forwardedRef) forwardedRef.current = node;
          }}
          type={type}
          variant={variant}
          onClick={onClick}
          {...rest}
        >
          {children}
        </Button>
      </span>
    );
  }
);
