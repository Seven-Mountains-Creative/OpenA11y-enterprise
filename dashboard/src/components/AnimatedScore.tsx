import { useEffect, useRef } from "react";
import gsap from "gsap";

export function AnimatedScore({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const state = { n: 0 };
    gsap.fromTo(
      node,
      { scale: 0.88, opacity: 0, filter: "blur(8px)" },
      { scale: 1, opacity: 1, filter: "blur(0px)", duration: 0.55, ease: "back.out(1.4)", clearProps: "filter" }
    );
    gsap.to(state, {
      n: value,
      duration: 1.1,
      ease: "power2.out",
      onUpdate: () => {
        node.textContent = String(Math.round(state.n));
      },
    });
  }, [value]);

  return (
    <span ref={ref} className="animated-score">
      {value}
    </span>
  );
}
