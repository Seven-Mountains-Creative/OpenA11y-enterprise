import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintWaves } from "./paints.js";

/** Layered ocean waves — remediation. */
export function WavesBg() {
  return (
    <BgFrame variant="waves">
      <AnimatedCanvas paint={paintWaves} />
    </BgFrame>
  );
}
