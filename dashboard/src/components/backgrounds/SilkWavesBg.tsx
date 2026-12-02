import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintSilkWaves } from "./paints.js";

/** Silk ribbons + crest waves — accept invite. */
export function SilkWavesBg() {
  return (
    <BgFrame variant="silk-waves">
      <AnimatedCanvas paint={paintSilkWaves} />
    </BgFrame>
  );
}
