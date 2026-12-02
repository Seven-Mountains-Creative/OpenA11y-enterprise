import type { ReactNode } from "react";
import { cn } from "../../lib/utils.js";

/** Decorative wrapper — never captures pointer events; includes readability veil. */
export function BgFrame({
  className,
  children,
  variant,
}: {
  className?: string;
  children: ReactNode;
  variant: string;
}) {
  return (
    <div className={cn("page-bg", `page-bg--${variant}`, className)} aria-hidden="true">
      {children}
      <div className="page-bg__readability" />
    </div>
  );
}
