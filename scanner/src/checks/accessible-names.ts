import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import {
  findDuplicateAdjacentNames,
  normalizeAccessibleText,
} from "./detector-utils.js";
import type { CustomFinding } from "./types.js";

/**
 * WAVE-class accessible name detectors: empty names on controls, title-as-sole-name,
 * SVG icons used as controls, duplicate adjacent names.
 */
export async function runAccessibleNameChecks(page: Page): Promise<CustomFinding[]> {
  const snap = await page.evaluate((cmpSel) => {
    const inConsent = (el: Element) => {
      try {
        return Boolean(el.closest(cmpSel));
      } catch {
        return false;
      }
    };
    const visible = (el: Element): boolean => {
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
      const r = (el as HTMLElement).getBoundingClientRect?.();
      return Boolean(r && r.width > 0.5 && r.height > 0.5);
    };
    const textOf = (el: Element | null): string =>
      el ? (el.textContent || "").replace(/\s+/g, " ").trim() : "";

    function labelledByText(el: Element): string {
      const ids = (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean);
      const parts: string[] = [];
      for (const id of ids) {
        const ref = document.getElementById(id);
        if (ref) parts.push(textOf(ref));
      }
      return parts.join(" ").trim();
    }

    function explicitLabelText(el: Element): string {
      if (el.closest("label")) return textOf(el.closest("label"));
      const id = el.getAttribute("id");
      if (!id) return "";
      const lab = document.querySelector(`label[for="${CSS.escape(id)}"]`);
      return textOf(lab);
    }

    type NameParts = {
      text: string;
      ariaLabel: string;
      labelledBy: string;
      title: string;
      alt: string;
      value: string;
      label: string;
      placeholder: string;
    };

    function nameParts(el: Element): NameParts {
      return {
        text: textOf(el),
        ariaLabel: (el.getAttribute("aria-label") || "").trim(),
        labelledBy: labelledByText(el),
        title: (el.getAttribute("title") || "").trim(),
        alt: (el.getAttribute("alt") || "").trim(),
        value: (el as HTMLInputElement).value?.trim?.() || (el.getAttribute("value") || "").trim(),
        label: explicitLabelText(el),
        placeholder: (el.getAttribute("placeholder") || "").trim(),
      };
    }

    function hasNonTitleName(p: NameParts, opts?: { allowValue?: boolean; allowAlt?: boolean }): boolean {
      if (p.ariaLabel || p.labelledBy || p.label || p.text) return true;
      if (opts?.allowValue && p.value) return true;
      if (opts?.allowAlt && p.alt) return true;
      return false;
    }

    function soleTitleName(p: NameParts, opts?: { allowValue?: boolean; allowAlt?: boolean }): boolean {
      if (!p.title) return false;
      if (hasNonTitleName(p, opts)) return false;
      if (p.placeholder) return false;
      return true;
    }

    const emptyLinks: Array<{ html: string; href: string }> = [];
    const emptyButtons: Array<{ html: string }> = [];
    const emptyInputs: Array<{ html: string; tag: string; type: string }> = [];
    const titleOnly: Array<{ html: string; tag: string }> = [];
    const svgControls: Array<{ html: string }> = [];
    const interactive: Array<{ name: string; tag: string; index: number; html: string }> = [];
    let idx = 0;

    document.querySelectorAll("a[href]").forEach((a) => {
      if (inConsent(a) || !visible(a)) return;
      const p = nameParts(a);
      const imgAlt = Array.from(a.querySelectorAll("img[alt]"))
        .map((img) => (img.getAttribute("alt") || "").trim())
        .filter(Boolean)
        .join(" ");
      const svgTitle = a.querySelector("svg title, svg [aria-label]");
      const svgName =
        svgTitle?.tagName === "TITLE"
          ? textOf(svgTitle)
          : (svgTitle?.getAttribute("aria-label") || "").trim();
      const combined = [p.text, p.ariaLabel, p.labelledBy, imgAlt, svgName, p.alt].join(" ").trim();
      if (!combined && !p.title) {
        emptyLinks.push({ html: a.outerHTML.slice(0, 280), href: a.getAttribute("href") || "" });
      } else if (soleTitleName({ ...p, text: combined }, { allowAlt: true })) {
        titleOnly.push({ html: a.outerHTML.slice(0, 260), tag: "a" });
      }
      const name = combined || p.title;
      if (name) {
        interactive.push({ name, tag: "a", index: idx++, html: a.outerHTML.slice(0, 160) });
      }
    });

    document.querySelectorAll("button, [role='button'], input[type='button'], input[type='submit'], input[type='reset'], input[type='image']").forEach((el) => {
      if (inConsent(el) || !visible(el)) return;
      const p = nameParts(el);
      const typ = (el.getAttribute("type") || "").toLowerCase();
      const imgAlt = Array.from(el.querySelectorAll("img[alt]"))
        .map((img) => (img.getAttribute("alt") || "").trim())
        .filter(Boolean)
        .join(" ");
      const isImageInput = el.tagName === "INPUT" && typ === "image";
      const combined = [p.text, p.ariaLabel, p.labelledBy, imgAlt, isImageInput ? p.alt : ""].join(" ").trim();
      const valueName = el.tagName === "INPUT" && typ !== "image" ? p.value : "";
      if (!combined && !valueName && !p.title) {
        emptyButtons.push({ html: el.outerHTML.slice(0, 280) });
      } else if (soleTitleName({ ...p, text: combined, value: valueName }, { allowValue: true, allowAlt: isImageInput })) {
        titleOnly.push({ html: el.outerHTML.slice(0, 260), tag: el.tagName.toLowerCase() });
      }
      const name = combined || valueName || p.title;
      if (name) {
        interactive.push({
          name,
          tag: el.tagName.toLowerCase(),
          index: idx++,
          html: el.outerHTML.slice(0, 160),
        });
      }
    });

    document.querySelectorAll("input, select, textarea").forEach((el) => {
      if (inConsent(el) || !visible(el)) return;
      const typ = (el.getAttribute("type") || "text").toLowerCase();
      if (["hidden", "button", "submit", "reset", "image"].includes(typ)) return;
      const p = nameParts(el);
      if (!hasNonTitleName(p) && !p.placeholder && !p.title) {
        emptyInputs.push({
          html: el.outerHTML.slice(0, 300),
          tag: el.tagName.toLowerCase(),
          type: typ,
        });
      } else if (soleTitleName(p)) {
        titleOnly.push({ html: el.outerHTML.slice(0, 260), tag: el.tagName.toLowerCase() });
      }
      const name = p.ariaLabel || p.labelledBy || p.label || p.title || p.placeholder;
      if (name) {
        interactive.push({
          name,
          tag: el.tagName.toLowerCase(),
          index: idx++,
          html: el.outerHTML.slice(0, 160),
        });
      }
    });

    document.querySelectorAll("map area[href]").forEach((area) => {
      if (inConsent(area)) return;
      const p = nameParts(area);
      if (!p.alt && !p.ariaLabel && !p.labelledBy && !p.title) {
        emptyInputs.push({ html: area.outerHTML.slice(0, 240), tag: "area", type: "area" });
      } else if (soleTitleName({ ...p, text: "" }, { allowAlt: true }) && !p.alt) {
        titleOnly.push({ html: area.outerHTML.slice(0, 220), tag: "area" });
      }
    });

    // SVG used as sole content of a control without a name on the host
    document.querySelectorAll("a[href] > svg:only-child, button > svg:only-child, [role='button'] > svg:only-child").forEach((svg) => {
      const host = svg.parentElement;
      if (!host || inConsent(host) || !visible(host)) return;
      const p = nameParts(host);
      const titleEl = svg.querySelector("title");
      const svgLabel =
        (svg.getAttribute("aria-label") || "").trim() ||
        textOf(titleEl) ||
        (svg.getAttribute("aria-labelledby") ? labelledByText(svg) : "");
      if (!p.ariaLabel && !p.labelledBy && !p.title && !svgLabel && !textOf(host).replace(/\s+/g, "")) {
        svgControls.push({ html: host.outerHTML.slice(0, 300) });
      }
    });

    return { emptyLinks, emptyButtons, emptyInputs, titleOnly, svgControls, interactive };
  }, CONSENT_BANNER_CSS_SELECTORS);

  const out: CustomFinding[] = [];

  for (const l of snap.emptyLinks.slice(0, 60)) {
    out.push({
      ruleId: "custom-link-empty-name",
      wcag: "2.4.4",
      description: "Link has no discernible accessible name (text, image alt, or ARIA) — WAVE-class empty link.",
      severity: "serious",
      selector: "a[href]",
      html: l.html,
    });
  }
  for (const b of snap.emptyButtons.slice(0, 60)) {
    out.push({
      ruleId: "custom-button-empty-name",
      wcag: "4.1.2",
      description: "Button / button-like control has no accessible name (WAVE-class empty button).",
      severity: "serious",
      selector: "button, [role='button']",
      html: b.html,
    });
  }
  for (const c of snap.emptyInputs.slice(0, 80)) {
    out.push({
      ruleId: c.tag === "area" ? "custom-area-empty-name" : "custom-input-empty-name",
      wcag: c.tag === "area" ? "1.1.1" : "4.1.2",
      description:
        c.tag === "area"
          ? "`<area>` lacks alt / ARIA name (WAVE-class image map area)."
          : `Visible <${c.tag}${c.type && c.type !== "area" ? ` type=${c.type}` : ""}> lacks an accessible name (label / ARIA).`,
      severity: "serious",
      selector: c.tag,
      html: c.html,
    });
  }
  for (const t of snap.titleOnly.slice(0, 50)) {
    out.push({
      ruleId: "custom-title-as-sole-name",
      wcag: "3.3.2",
      description:
        `\`${t.tag}\` relies on \`title\` alone for its accessible name — \`title\` is inconsistently exposed to AT (WAVE label_title alert). Prefer a visible \`<label>\` or \`aria-label\`.`,
      severity: "moderate",
      selector: t.tag,
      html: t.html,
      issueStatus: "needs_review",
    });
  }
  for (const s of snap.svgControls.slice(0, 40)) {
    out.push({
      ruleId: "custom-svg-control-missing-name",
      wcag: "4.1.2",
      description:
        "Interactive control whose only content is an `<svg>` without a host or SVG accessible name.",
      severity: "serious",
      selector: "a > svg, button > svg",
      html: s.html,
    });
  }

  const dups = findDuplicateAdjacentNames(
    snap.interactive.map((x) => ({
      name: normalizeAccessibleText(x.name),
      tag: x.tag,
      index: x.index,
    })),
    { maxIndexGap: 2 }
  );
  for (const d of dups.slice(0, 30)) {
    out.push({
      ruleId: "custom-duplicate-adjacent-names",
      wcag: "2.4.4",
      description: `Adjacent interactive controls share the same accessible name "${d.name.slice(0, 80)}" (${d.tags.join(", ")}) — ambiguous in AT lists (heuristic).`,
      severity: "moderate",
      issueStatus: "needs_review",
    });
  }

  return out;
}
