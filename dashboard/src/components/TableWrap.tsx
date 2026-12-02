import type { ReactNode } from "react";
import { cn } from "../lib/utils.js";

export function TableWrap({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("table-wrap", className)}>{children}</div>;
}
