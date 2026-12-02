import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintDarkVeil } from "./paints.js";

/** Deep vignette + sweeping mist — login. */
export function DarkVeilBg() {
  return (
    <BgFrame variant="dark-veil">
      <AnimatedCanvas paint={paintDarkVeil} />
    </BgFrame>
  );
}
