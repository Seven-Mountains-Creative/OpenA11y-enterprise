import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintTerminalGrid } from "./paints.js";

/** Grid + scanline — admin health. */
export function TerminalGridBg() {
  return (
    <BgFrame variant="terminal-grid">
      <AnimatedCanvas paint={paintTerminalGrid} />
    </BgFrame>
  );
}
