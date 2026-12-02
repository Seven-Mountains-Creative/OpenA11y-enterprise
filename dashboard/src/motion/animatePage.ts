import gsap from "gsap";
import { MOTION, motionEnabled } from "./theme.js";

const BLOCK_SELECTORS = [
  ".motion-page h1",
  ".motion-page h2",
  ".motion-page h3",
  ".motion-page h4",
  ".motion-page .callout",
  ".motion-page .card",
  ".motion-page .hero-panel > *:not(.text-generate)",
  ".motion-page .compare-grid",
  ".motion-page .registry-list > li",
  ".motion-page table",
  ".motion-page .issue-card",
  ".motion-page .activity-log",
].join(", ");

const HIDDEN = {
  opacity: 0,
  y: MOTION.y,
  filter: `blur(${MOTION.blurPx}px)`,
};

const visibleTo = (stagger: number) => ({
  opacity: 1,
  y: 0,
  filter: "blur(0px)",
  duration: MOTION.duration,
  ease: MOTION.ease,
  stagger,
  clearProps: "filter",
});

export function animateBlurReveal(
  container: HTMLElement,
  opts?: { selector?: string; stagger?: number }
): gsap.core.Timeline | gsap.core.Tween | null {
  if (!motionEnabled()) return null;
  /* Sales portal owns its GSAP timelines — avoid dual opacity/y on the same surface. */
  if (!opts?.selector && container.querySelector(".sales-experience")) return null;

  if (opts?.selector) {
    const targets = container.querySelectorAll<HTMLElement>(opts.selector);
    if (!targets.length) return null;
    gsap.set(targets, HIDDEN);
    return gsap.to(targets, visibleTo(opts.stagger ?? MOTION.stagger));
  }

  const words = container.querySelectorAll<HTMLElement>(".text-generate__word");
  const blocks = container.querySelectorAll<HTMLElement>(BLOCK_SELECTORS);
  const all = [...words, ...blocks];
  if (!all.length) return null;

  gsap.set(all, HIDDEN);

  const tl = gsap.timeline();
  if (words.length) {
    tl.to(words, visibleTo(MOTION.wordStagger));
  }
  if (blocks.length) {
    tl.to(
      blocks,
      visibleTo(MOTION.stagger),
      words.length ? "<0.12" : 0
    );
  }
  return tl;
}
