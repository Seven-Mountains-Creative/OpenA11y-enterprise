import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintDottedWaves } from "./paints.js";

/** Dot field + wave crests — hosted inventory. */
export function DottedWavesBg() {
  return (
    <BgFrame variant="dotted-waves">
      <AnimatedCanvas paint={paintDottedWaves} />
    </BgFrame>
  );
}
