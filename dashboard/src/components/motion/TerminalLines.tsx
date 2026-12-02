import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { motionEnabled } from "../../motion/theme.js";

type Props = {
  lines: string[];
  className?: string;
};

/**
 * Terminal-replay style line reveal for admin surfaces. GSAP opacity only.
 * Decorative accompaniment — does not replace real status data.
 */
export function TerminalLines({ lines, className }: Props) {
  const ref = useRef<HTMLPreElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !motionEnabled()) return;
    const rows = el.querySelectorAll<HTMLElement>(".term-line");
    const ctx = gsap.context(() => {
      gsap.fromTo(
        rows,
        { opacity: 0 },
        { opacity: 1, duration: 0.28, stagger: 0.07, ease: "none" }
      );
    }, el);
    return () => ctx.revert();
  }, [lines]);

  return (
    <pre ref={ref} className={className ?? "terminal-lines"} aria-hidden>
      {lines.map((line, i) => (
        <div key={`${i}-${line.slice(0, 12)}`} className="term-line">
          <span className="term-line__prompt">›</span> {line}
        </div>
      ))}
    </pre>
  );
}
