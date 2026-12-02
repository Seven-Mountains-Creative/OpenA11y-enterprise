import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { BRAND, ORG } from "../../brand.js";
import { motionEnabled } from "../../motion/theme.js";
import { Button } from "../ui/index.js";

gsap.registerPlugin(useGSAP);

export type SalesResultsModalProps = {
  open: boolean;
  onClose: () => void;
  businessName?: string | null;
  websiteUrl?: string | null;
  children: ReactNode;
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Pitch-ready results popup for Sales scans.
 * Focus trap + Escape + focus restore; GSAP entrance when motion allowed.
 */
export function SalesResultsModal({
  open,
  onClose,
  businessName,
  websiteUrl,
  children,
}: SalesResultsModalProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  const subtitle =
    businessName && websiteUrl
      ? `${businessName} · ${websiteUrl}`
      : websiteUrl || businessName || "Scan results ready";

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    document.documentElement.classList.add("sales-results-modal-open");
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const t = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    return () => {
      window.clearTimeout(t);
      document.documentElement.classList.remove("sales-results-modal-open");
      document.body.style.overflow = prevOverflow;
      restoreFocusRef.current?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true"
      );
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useGSAP(
    () => {
      if (!open || !motionEnabled() || !panelRef.current) return;
      gsap.fromTo(
        panelRef.current,
        { autoAlpha: 0, y: 24, scale: 0.97, filter: "blur(8px)" },
        { autoAlpha: 1, y: 0, scale: 1, filter: "blur(0px)", duration: 0.45, ease: "power3.out" }
      );
    },
    { dependencies: [open], scope: panelRef, revertOnUpdate: true }
  );

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={dialogRef}
      className="sales-results-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
    >
      <button
        type="button"
        className="sales-results-modal__backdrop"
        aria-label="Close scan results"
        onClick={onClose}
      />
      <div ref={panelRef} className="sales-results-modal__panel" tabIndex={-1}>
        <header className="sales-results-modal__head">
          <div className="sales-results-modal__brand">
            <img
              className="sales-results-modal__mark"
              src={ORG.logos.markGreen}
              alt=""
              width={36}
              height={36}
              decoding="async"
            />
            <div>
              <p className="sales-results-modal__eyebrow">
                {ORG.short} · {BRAND.short}
              </p>
              <h2 id={titleId} className="sales-results-modal__title">
                Scan results
              </h2>
            </div>
          </div>
          <Button
            ref={closeBtnRef}
            type="button"
            variant="ghost"
            className="sales-results-modal__close"
            onClick={onClose}
          >
            Close
          </Button>
        </header>
        <p id={descId} className="sales-results-modal__subtitle muted">
          {subtitle}
        </p>
        <div className="sales-results-modal__body">{children}</div>
      </div>
    </div>,
    document.body
  );
}
