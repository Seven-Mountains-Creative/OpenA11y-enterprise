import type { LabelHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils.js";

export function Label({ className, children, ...props }: LabelHTMLAttributes<HTMLLabelElement> & { children: ReactNode }) {
  return (
    <label className={cn("ui-label", className)} {...props}>
      {children}
    </label>
  );
}
