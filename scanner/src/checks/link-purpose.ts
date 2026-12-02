import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import {
  findAmbiguousSameTextLinks,
  isSuspiciousLinkText,
  normalizeAccessibleText,
} from "./detector-utils.js";
import type { CustomFinding } from "./types.js";

/** WAVE-class link purpose / redundancy / same-text→different-URL alerts. */
export async function runLinkPurposeChecks(page: Page): Promise<CustomFinding[]> {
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
    const linkName = (a: Element): string => {
      const aria = (a.getAttribute("aria-label") || "").trim();
      if (aria) return aria;
      const ids = (a.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean);
      if (ids.length) {
        return ids
          .map((id) => document.getElementById(id)?.textContent || "")
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
      }
      const imgAlts = Array.from(a.querySelectorAll("img[alt]"))
        .map((img) => (img.getAttribute("alt") || "").trim())
        .filter(Boolean);
      const text = (a.textContent || "").replace(/\s+/g, " ").trim();
      return [text, ...imgAlts].join(" ").replace(/\s+/g, " ").trim();
    };

    const links: Array<{ text: string; href: string; html: string; abs: string }> = [];
    document.querySelectorAll("a[href]").forEach((a, i) => {
      if (i > 500) return;
      if (inConsent(a) || !visible(a)) return;
      const href = (a.getAttribute("href") || "").trim();
      if (!href || href === "#" || href.toLowerCase().startsWith("javascript:")) return;
      let abs = href;
      try {
        abs = new URL(href, location.href).href;
      } catch {
        /* keep */
      }
      links.push({
        text: linkName(a),
        href,
        abs,
        html: a.outerHTML.slice(0, 260),
      });
    });

    // Adjacent redundant links (same href + same/empty text) — WAVE link_redundant
    const redundant: Array<{ html: string }> = [];
    const anchors = Array.from(document.querySelectorAll("a[href]")).filter(
      (a) => !inConsent(a) && visible(a)
    );
    for (let i = 0; i < anchors.length - 1 && redundant.length < 40; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      if (a.parentElement !== b.parentElement) continue;
      const ha = (a.getAttribute("href") || "").trim();
      const hb = (b.getAttribute("href") || "").trim();
      if (!ha || ha !== hb) continue;
      const ta = linkName(a);
      const tb = linkName(b);
      if (ta && tb && ta.toLowerCase() !== tb.toLowerCase()) continue;
      redundant.push({ html: a.outerHTML.slice(0, 200) + " | " + b.outerHTML.slice(0, 200) });
    }

    // Office / document link inventory (WAVE alerts)
    const docs: Array<{ kind: string; html: string; href: string }> = [];
    for (const l of links) {
      const path = l.abs.split("?")[0].toLowerCase();
      let kind = "";
      if (/\.docx?$/i.test(path)) kind = "word";
      else if (/\.xlsx?$/i.test(path)) kind = "excel";
      else if (/\.pptx?$/i.test(path)) kind = "powerpoint";
      else if (/\.(zip|rar|7z|csv|rtf|odt|ods)$/i.test(path)) kind = "document";
      if (kind) docs.push({ kind, html: l.html, href: l.abs });
    }

    return { links, redundant, docs };
  }, CONSENT_BANNER_CSS_SELECTORS);

  const out: CustomFinding[] = [];

  for (const l of snap.links) {
    if (!isSuspiciousLinkText(l.text)) continue;
    out.push({
      ruleId: "custom-link-suspicious-text",
      wcag: "2.4.4",
      description: `Link text "${normalizeAccessibleText(l.text).slice(0, 40)}" is non-descriptive alone (WAVE link_suspicious — e.g. “click here”, “read more”, “learn more”).`,
      severity: "moderate",
      selector: "a[href]",
      html: l.html,
      issueStatus: "needs_review",
    });
    if (out.filter((f) => f.ruleId === "custom-link-suspicious-text").length >= 40) break;
  }

  const ambiguous = findAmbiguousSameTextLinks(
    snap.links
      .filter((l) => l.text.trim())
      .map((l) => ({ text: l.text, href: l.abs })),
    { minTextLength: 3 }
  );
  for (const a of ambiguous.slice(0, 25)) {
    out.push({
      ruleId: "custom-link-same-text-different-urls",
      wcag: "2.4.4",
      description: `Same visible link text "${a.text.slice(0, 60)}" points to ${a.hrefs.length} different URLs — ambiguous without context (alert).`,
      severity: "moderate",
      issueStatus: "needs_review",
      html: a.hrefs.slice(0, 3).join(" | ").slice(0, 300),
    });
  }

  for (const r of snap.redundant.slice(0, 25)) {
    out.push({
      ruleId: "custom-link-redundant-adjacent",
      wcag: "2.4.4",
      description:
        "Adjacent links share the same destination (and similar/empty names) — often a redundant image+text pair that should be one link (WAVE link_redundant).",
      severity: "minor",
      selector: "a[href]",
      html: r.html,
      issueStatus: "needs_review",
    });
  }

  const docRule: Record<string, string> = {
    word: "custom-link-word-document",
    excel: "custom-link-excel-document",
    powerpoint: "custom-link-powerpoint-document",
    document: "custom-link-office-document",
  };
  const seenDoc = new Set<string>();
  for (const d of snap.docs.slice(0, 40)) {
    const key = `${d.kind}|${d.href}`;
    if (seenDoc.has(key)) continue;
    seenDoc.add(key);
    out.push({
      ruleId: docRule[d.kind] || "custom-link-office-document",
      wcag: "1.1.1",
      description: `Link to a downloadable ${d.kind} file — document accessibility cannot be verified in HTML automation (WAVE-class document alert; needs_review).`,
      severity: "moderate",
      selector: "a[href]",
      html: d.html,
      issueStatus: "needs_review",
    });
  }

  return out;
}
