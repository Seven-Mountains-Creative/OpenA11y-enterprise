import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintLightRays } from "./paints.js";

/** Rotating conic light rays. */
export function LightRaysBg() {
  return (
    <BgFrame variant="light-rays">
      <AnimatedCanvas paint={paintLightRays} />
    </BgFrame>
  );
}
