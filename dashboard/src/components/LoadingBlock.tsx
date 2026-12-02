import { cn } from "../lib/utils.js";

type LoadingBlockProps = {
  label?: string;
  rows?: number;
  className?: string;
};

/** Calm skeleton placeholder — respects reduced-motion via CSS. */
export function LoadingBlock({ label = "Loading…", rows = 3, className }: LoadingBlockProps) {
  return (
    <div className={cn("loading-block", className)} role="status" aria-live="polite" aria-busy="true">
      <p className="loading-block__label muted-sm">{label}</p>
      <div className="loading-block__rows" aria-hidden>
        {Array.from({ length: Math.max(1, Math.min(rows, 6)) }, (_, i) => (
          <div key={i} className="loading-block__bar" style={{ width: `${92 - i * 12}%` }} />
        ))}
      </div>
    </div>
  );
}
