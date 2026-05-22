import type { ReactNode } from "react";

/** Gradient headline; entrance uses global blur-reveal (MotionPage). */
export function HeroHighlight({
  children,
  as: Tag = "h1",
  className = "",
}: {
  children: ReactNode;
  as?: "h1" | "h2" | "p";
  className?: string;
}) {
  return <Tag className={`hero-highlight ${className}`.trim()}>{children}</Tag>;
}
