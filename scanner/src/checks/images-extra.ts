import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import {
  altsAreRedundant,
  emptyAltAppearsContentSized,
  isSuspiciousAltText,
  normalizeAccessibleText,
} from "./detector-utils.js";
import type { CustomFinding } from "./types.js";

/** WAVE-class image alerts: suspicious/redundant/duplicate alt, linked/image-button alts, content-sized empty alt. */
export async function runImagesExtraChecks(page: Page): Promise<CustomFinding[]> {
  const snap = await page.evaluate((cmpSel) => {
    const inConsent = (el: Element) => {
      try {
        return Boolean(el.closest(cmpSel));
      } catch {
        return false;
      }
    };
    const imgs: Array<{
      alt: string | null;
      html: string;
      w: number;
      h: number;
      inLink: boolean;
      adjacentText: string;
      role: string;
      ariaHidden: string | null;
      isInputImage: boolean;
    }> = [];

    document.querySelectorAll("img, input[type='image']").forEach((el, idx) => {
      if (idx > 220) return;
      if (inConsent(el)) return;
      const isInputImage = el.tagName === "INPUT";
      const alt = el.getAttribute("alt");
      const role = (el.getAttribute("role") || "").toLowerCase();
      const rect = (el as HTMLElement).getBoundingClientRect?.();
      const w =
        rect?.width ||
        (el as HTMLImageElement).naturalWidth ||
        Number(el.getAttribute("width")) ||
        0;
      const h =
        rect?.height ||
        (el as HTMLImageElement).naturalHeight ||
        Number(el.getAttribute("height")) ||
        0;

      let adjacentText = "";
      const parent = el.parentElement;
      if (parent) {
        const clone = parent.cloneNode(true) as HTMLElement;
        clone.querySelectorAll("img, input[type='image'], script, style").forEach((n) => n.remove());
        adjacentText = (clone.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200);
      }
      // Sibling text
      if (!adjacentText && el.nextSibling) {
        adjacentText = (el.nextSibling.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200);
      }

      imgs.push({
        alt,
        html: el.outerHTML.slice(0, 300),
        w,
        h,
        inLink: Boolean(el.closest("a[href]")),
        adjacentText,
        role,
        ariaHidden: el.getAttribute("aria-hidden"),
        isInputImage,
      });
    });

    return imgs;
  }, CONSENT_BANNER_CSS_SELECTORS);

  const out: CustomFinding[] = [];
  const recentAlts: string[] = [];

  for (const img of snap) {
    if (img.role === "presentation" || img.role === "none") continue;

    if (img.isInputImage && (img.alt === null || !String(img.alt).trim())) {
      out.push({
        ruleId: "custom-input-image-alt-missing",
        wcag: "1.1.1",
        description: "`<input type=\"image\">` missing non-empty `alt` (WAVE alt_input_missing).",
        severity: "serious",
        selector: "input[type='image']",
        html: img.html,
      });
      continue;
    }

    if (img.inLink && img.alt === null) {
      out.push({
        ruleId: "custom-linked-img-alt-missing",
        wcag: "1.1.1",
        description: "Linked `<img>` missing `alt` — link purpose may be unknown (WAVE alt_link_missing).",
        severity: "serious",
        selector: "a img",
        html: img.html,
      });
    }

    if (img.alt === "" && img.ariaHidden !== "true") {
      if (emptyAltAppearsContentSized(img.w, img.h)) {
        out.push({
          ruleId: "custom-img-empty-alt-content-sized",
          wcag: "1.1.1",
          description: `Content-sized image (${Math.round(img.w)}×${Math.round(img.h)}) uses empty \`alt\` — confirm decorative; otherwise provide a text alternative (stricter WAVE-like heuristic).`,
          severity: "moderate",
          selector: "img",
          html: img.html,
          issueStatus: "needs_review",
        });
      }
    }

    const alt = img.alt;
    if (alt && alt.trim()) {
      if (isSuspiciousAltText(alt)) {
        out.push({
          ruleId: "custom-img-alt-suspicious",
          wcag: "1.1.1",
          description: `Suspicious alternative text "${normalizeAccessibleText(alt).slice(0, 60)}" (filename/placeholder/very long — WAVE alt_suspicious / alt_long).`,
          severity: "moderate",
          selector: "img",
          html: img.html,
          issueStatus: "needs_review",
        });
      }
      if (altsAreRedundant(alt, img.adjacentText)) {
        out.push({
          ruleId: "custom-img-alt-redundant",
          wcag: "1.1.1",
          description:
            "Image `alt` duplicates adjacent visible text (WAVE alt_redundant) — often better as empty alt if decorative, or unique if informative.",
          severity: "minor",
          selector: "img",
          html: img.html,
          issueStatus: "needs_review",
        });
      }
      const norm = normalizeAccessibleText(alt);
      if (norm && recentAlts.slice(-3).includes(norm)) {
        out.push({
          ruleId: "custom-img-alt-duplicate-nearby",
          wcag: "1.1.1",
          description: `Nearby images share the same alt "${norm.slice(0, 60)}" (WAVE alt_duplicate).`,
          severity: "minor",
          selector: "img",
          html: img.html,
          issueStatus: "needs_review",
        });
      }
      recentAlts.push(norm);
    }
  }

  return out.slice(0, 120);
}
