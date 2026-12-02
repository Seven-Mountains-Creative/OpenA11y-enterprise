import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/utils.js";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "accent";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
};

const variantClass: Record<ButtonVariant, string> = {
  primary: "ui-btn ui-btn--primary",
  secondary: "ui-btn ui-btn--secondary",
  ghost: "ui-btn ui-btn--ghost",
  danger: "ui-btn ui-btn--danger",
  accent: "ui-btn ui-btn--accent",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "secondary", type = "button", ...props },
  ref
) {
  return <button ref={ref} type={type} className={cn(variantClass[variant], className)} {...props} />;
});
