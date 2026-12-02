import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import gsap from "gsap";
import { motionEnabled, MOTION } from "../../motion/theme.js";
import { cn } from "../../lib/utils.js";

type StaggerListProps = {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Selector for staggered children (default: direct children). */
  itemSelector?: string;
  as?: "ul" | "div" | "ol";
};

/**
 * Signature list stagger — GSAP only (opacity/y). Reduced-motion: no animation.
 */
export function StaggerList({
  children,
  className,
  style,
  itemSelector = ":scope > *",
  as: Tag = "ul",
}: StaggerListProps) {
  const ref = useRef<HTMLUListElement | HTMLDivElement | HTMLOListElement>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !motionEnabled()) return;
    const items = root.querySelectorAll<HTMLElement>(itemSelector);
    if (!items.length) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        items,
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: MOTION.duration * 0.85,
          stagger: MOTION.stagger,
          ease: MOTION.ease,
          clearProps: "all",
        }
      );
    }, root);
    return () => ctx.revert();
  }, [itemSelector, children]);

  return (
    <Tag ref={ref as never} className={cn("stagger-list", className)} style={style}>
      {children}
    </Tag>
  );
}
