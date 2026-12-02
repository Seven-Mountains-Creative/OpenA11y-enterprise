import { useEffect, useRef, type InputHTMLAttributes } from "react";
import gsap from "gsap";
import { motionEnabled } from "../../motion/theme.js";
import { Input } from "../ui/Input.js";

type Props = {
  value: string;
  onChange: (value: string) => void;
  busy: boolean;
  disabled?: boolean;
  id?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "disabled">;

/**
 * Signature interaction: URL “lens focus” + scan pulse.
 * Motion owner: GSAP only (ring scale/opacity + sweep — not Framer Motion).
 *
 * Keyboard: native focus/blur; Enter submits the parent form.
 * Touch: same focus ritual on tap into the field.
 * Reduced motion: static ring opacity; busy state uses class only (no pulse).
 */
export function ScanLensField({ value, onChange, busy, disabled, id = "sales-url", ...rest }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);
  const sweepRef = useRef<HTMLSpanElement>(null);
  const wellRef = useRef<HTMLDivElement>(null);
  const focusTween = useRef<gsap.core.Tween | gsap.core.Timeline | null>(null);

  useEffect(() => {
    return () => {
      focusTween.current?.kill();
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const ring = ringRef.current;
    const sweep = sweepRef.current;
    if (!root || !ring || !sweep) return;

    root.classList.toggle("sales-lens--busy", busy);

    if (!busy || !motionEnabled()) {
      gsap.set(ring, { scale: 1, opacity: busy ? 0.55 : 0.35 });
      gsap.set(sweep, { opacity: busy ? 0.35 : 0, rotate: 0 });
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        ring,
        { scale: 1, opacity: 0.45 },
        {
          scale: 1.06,
          opacity: 0.9,
          duration: 1.15,
          ease: "sine.inOut",
          yoyo: true,
          repeat: -1,
        }
      );
      gsap.fromTo(
        sweep,
        { rotate: -14, opacity: 0.12 },
        {
          rotate: 14,
          opacity: 0.5,
          duration: 1.7,
          ease: "sine.inOut",
          yoyo: true,
          repeat: -1,
        }
      );
    }, root);

    return () => ctx.revert();
  }, [busy]);

  function playFocus(entering: boolean) {
    const ring = ringRef.current;
    const well = wellRef.current;
    if (!ring || !well) return;
    focusTween.current?.kill();

    if (!motionEnabled()) {
      ring.style.opacity = entering || busy ? "0.7" : "0.35";
      return;
    }

    if (entering) {
      focusTween.current = gsap
        .timeline()
        .to(ring, { scale: 1.04, opacity: 0.92, duration: 0.35, ease: "power2.out" }, 0)
        .to(well, { y: -1, duration: 0.35, ease: "power2.out" }, 0);
    } else if (!busy) {
      focusTween.current = gsap
        .timeline()
        .to(ring, { scale: 1, opacity: 0.35, duration: 0.28, ease: "power2.inOut" }, 0)
        .to(well, { y: 0, duration: 0.28, ease: "power2.inOut" }, 0);
    }
  }

  return (
    <div ref={rootRef} className={`sales-lens${busy ? " sales-lens--busy" : ""}`} data-signature="scan-lens">
      <span ref={ringRef} className="sales-lens__ring" aria-hidden />
      <span ref={sweepRef} className="sales-lens__sweep" aria-hidden />
      <div ref={wellRef} className="sales-lens__well">
        <label htmlFor={id} className="sales-lens__label">
          Website URL
        </label>
        <Input
          {...rest}
          id={id}
          type="url"
          required
          autoComplete="url"
          inputMode="url"
          placeholder="https://www.prospect-site.com"
          value={value}
          disabled={disabled || busy}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => playFocus(true)}
          onBlur={() => playFocus(false)}
          aria-describedby="sales-lens-hint"
        />
        <p id="sales-lens-hint" className="sales-lens__hint">
          Full accessibility scan · desktop + mobile · reports to your login email
        </p>
      </div>
    </div>
  );
}
