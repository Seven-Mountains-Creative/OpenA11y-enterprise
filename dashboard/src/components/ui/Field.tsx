import type { CSSProperties, ReactNode } from "react";
import { cn } from "../../lib/utils.js";
import { Label } from "./Label.js";

type FieldProps = {
  label?: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
};

export function Field({ label, htmlFor, hint, error, className, style, children }: FieldProps) {
  return (
    <div className={cn("ui-field", className)} style={style}>
      {label != null ? <Label htmlFor={htmlFor}>{label}</Label> : null}
      {children}
      {hint && !error ? <p className="ui-field__hint">{hint}</p> : null}
      {error ? (
        <p className="ui-field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
