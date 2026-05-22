/** Aurora-style mesh background (inspired by common Aceternity UI patterns). */
export function AuroraBackground({ scanning = false }: { scanning?: boolean }) {
  return (
    <div className={`fx-aurora ${scanning ? "fx-aurora--scanning" : ""}`} aria-hidden>
      <div className="fx-aurora__blob fx-aurora__blob--a" />
      <div className="fx-aurora__blob fx-aurora__blob--b" />
      <div className="fx-aurora__blob fx-aurora__blob--c" />
    </div>
  );
}
