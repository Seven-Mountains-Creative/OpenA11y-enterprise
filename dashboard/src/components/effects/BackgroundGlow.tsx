/** Dotted / radial glow layers (Dotted Glow + Spotlight–style, Aceternity-inspired). */
export function BackgroundGlow({ active }: { active: boolean }) {
  return (
    <div className={`fx-glow ${active ? "fx-glow--active" : ""}`} aria-hidden>
      <div className="fx-glow__spot fx-glow__spot--l" />
      <div className="fx-glow__spot fx-glow__spot--r" />
    </div>
  );
}
