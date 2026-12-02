import type { ReactNode } from "react";
import { cn } from "../lib/utils.js";

type ErrorAlertProps = {
  title?: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  className?: string;
};

export function ErrorAlert({ title = "Something went wrong", children, hint, className }: ErrorAlertProps) {
  return (
    <div className={cn("error-alert", className)} role="alert">
      <p className="error-alert__title">{title}</p>
      <div className="error-alert__body">{children}</div>
      {hint ? <p className="error-alert__hint muted-sm">{hint}</p> : null}
    </div>
  );
}
