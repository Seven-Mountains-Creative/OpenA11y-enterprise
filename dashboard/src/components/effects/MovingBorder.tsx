import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils.js";

/** Animated gradient border wrapper (Moving Border–style). */
export function MovingBorder({
  children,
  className = "",
  innerClassName = "",
  ...props
}: {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={cn("moving-border", className)} {...props}>
      <span className={cn("moving-border__inner", innerClassName)}>{children}</span>
    </button>
  );
}
