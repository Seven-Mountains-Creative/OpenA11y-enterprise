import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "../../lib/utils.js";

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label?: ReactNode;
};

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { className, label, id, children, ...props },
  ref
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const control = (
    <input ref={ref} id={inputId} type="checkbox" className={cn("ui-checkbox", className)} {...props} />
  );
  if (label == null && children == null) return control;
  return (
    <label className="ui-check" htmlFor={inputId}>
      {control}
      <span className="ui-check__text">{label ?? children}</span>
    </label>
  );
});
