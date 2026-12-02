import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintSilk } from "./paints.js";

/** Flowing silk ribbons with ridge line — sales portal. */
export function SilkBg() {
  return (
    <BgFrame variant="silk">
      <AnimatedCanvas paint={paintSilk} />
    </BgFrame>
  );
}
