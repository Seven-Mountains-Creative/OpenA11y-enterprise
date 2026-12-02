import gsap from "gsap";
import { useGSAP } from "@gsap/react";

let registered = false;

/** Idempotent GSAP + useGSAP registration for the sales motion kit. */
export function registerMotionKit(): void {
  if (registered) return;
  gsap.registerPlugin(useGSAP);
  registered = true;
}

export { gsap, useGSAP };
