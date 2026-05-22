import { useMemo } from "react";

/** Meteor streaks (Meteor Effect–style) — only while scanner is active. */
export function ScanMeteors({ active }: { active: boolean }) {
  const meteors = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        id: i,
        left: `${8 + (i * 6.2) % 88}%`,
        delay: `${(i * 0.55) % 5}s`,
        duration: `${2.2 + (i % 4) * 0.35}s`,
        rotate: -35 - (i % 3) * 8,
      })),
    []
  );

  if (!active) return null;

  return (
    <div className="fx-meteors" aria-hidden>
      {meteors.map((m) => (
        <span
          key={m.id}
          className="fx-meteor"
          style={{
            left: m.left,
            animationDelay: m.delay,
            animationDuration: m.duration,
            ["--meteor-rotate" as string]: `${m.rotate}deg`,
          }}
        />
      ))}
    </div>
  );
}
