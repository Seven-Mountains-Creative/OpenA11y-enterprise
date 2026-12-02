import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintOrbitRings } from "./paints.js";

/** Orbiting elliptical rings — Plesk servers. */
export function OrbitRingsBg() {
  return (
    <BgFrame variant="orbit-rings">
      <AnimatedCanvas paint={paintOrbitRings} />
    </BgFrame>
  );
}
