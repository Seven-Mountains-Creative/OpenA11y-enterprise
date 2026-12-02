import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintAuroraBlur } from "./paints.js";

/** Heavier aurora bands — overview scanner. */
export function AuroraBlurBg() {
  return (
    <BgFrame variant="aurora-blur">
      <AnimatedCanvas paint={paintAuroraBlur} />
    </BgFrame>
  );
}
