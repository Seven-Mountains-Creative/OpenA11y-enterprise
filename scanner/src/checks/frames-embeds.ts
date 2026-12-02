import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import {
  isCrossOriginFrameUrl,
  isSameOriginFrameUrl,
  originOf,
} from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

/** Frames, iframes, embedded objects — including explicit third-party embed warnings. */
export async function runFrameEmbedChecks(page: Page): Promise<CustomFinding[]> {
  const out: CustomFinding[] = await page.evaluate((cmpSel) => {
    const findings: CustomFinding[] = [];
    const inConsent = (el: Element) => {
      try {
        return Boolean(el.closest(cmpSel));
      } catch {
        return false;
      }
    };
    const isCmpHelperIframe = (frame: HTMLIFrameElement) => {
      const w = Number(frame.getAttribute("width")) || frame.offsetWidth || 0;
      const h = Number(frame.getAttribute("height")) || frame.offsetHeight || 0;
      const style = frame.getAttribute("style") || "";
      const tiny = (w > 0 && w <= 1) || (h > 0 && h <= 1) || /width:\s*1(?:px)?/i.test(style);
      const hidden =
        /visibility:\s*hidden/i.test(style) ||
        /display:\s*none/i.test(style) ||
        /opacity:\s*0/i.test(style) ||
        /position:\s*absolute/i.test(style);
      return tiny && hidden;
    };

    document.querySelectorAll("iframe").forEach((frame, idx) => {
      if (idx > 50) return;
      if (inConsent(frame) || isCmpHelperIframe(frame as HTMLIFrameElement)) return;
      const t = frame.getAttribute("title");
      if (!t || !t.trim()) {
        findings.push({
          ruleId: "custom-iframe-title",
          wcag: "4.1.2",
          description: "`<iframe>` missing non-empty `title`.",
          severity: "moderate",
          selector: "iframe",
          html: frame.outerHTML.slice(0, 300),
        });
      }
    });

    document.querySelectorAll("frame").forEach((frame, idx) => {
      if (idx > 30) return;
      if (inConsent(frame)) return;
      const t = frame.getAttribute("title");
      if (!t || !t.trim()) {
        findings.push({
          ruleId: "custom-frame-title",
          wcag: "4.1.2",
          description: "`<frame>` missing non-empty `title` (legacy frameset).",
          severity: "moderate",
          selector: "frame",
          html: frame.outerHTML.slice(0, 240),
        });
      }
    });

    document.querySelectorAll("object, embed").forEach((el, idx) => {
      if (idx > 40) return;
      if (inConsent(el)) return;
      const title = el.getAttribute("title");
      const aria = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby");
      if (!title?.trim() && !aria?.trim()) {
        findings.push({
          ruleId: "custom-object-embed-name",
          wcag: "4.1.2",
          description: `\`<${el.tagName.toLowerCase()}>\` without \`title\` or ARIA name — ensure embedded content is identifiable.`,
          severity: "minor",
          selector: el.tagName.toLowerCase(),
          html: el.outerHTML.slice(0, 260),
        });
      }
    });

    return findings;
  }, CONSENT_BANNER_CSS_SELECTORS);

  const pageUrl = page.url();
  const pageOrigin = originOf(pageUrl);
  const seenCrossOrigins = new Set<string>();
  const seenSameOrigin = new Set<string>();

  const iframeMeta = await page.evaluate((cmpSel) => {
    const inConsent = (el: Element) => {
      try {
        return Boolean(el.closest(cmpSel));
      } catch {
        return false;
      }
    };
    const isCmpHelperIframe = (frame: HTMLIFrameElement) => {
      const w = Number(frame.getAttribute("width")) || frame.offsetWidth || 0;
      const h = Number(frame.getAttribute("height")) || frame.offsetHeight || 0;
      const style = frame.getAttribute("style") || "";
      const tiny = (w > 0 && w <= 1) || (h > 0 && h <= 1) || /width:\s*1(?:px)?/i.test(style);
      const hidden =
        /visibility:\s*hidden/i.test(style) ||
        /display:\s*none/i.test(style) ||
        /opacity:\s*0/i.test(style) ||
        /position:\s*absolute/i.test(style);
      return tiny && hidden;
    };
    return Array.from(document.querySelectorAll("iframe")).slice(0, 40).map((frame, index) => {
      const el = frame as HTMLIFrameElement;
      let abs = "";
      try {
        abs = el.src ? new URL(el.src, location.href).href : "";
      } catch {
        abs = el.src || "";
      }
      return {
        index,
        src: abs,
        title: (el.getAttribute("title") || "").trim(),
        skip: inConsent(el) || isCmpHelperIframe(el),
        html: el.outerHTML.slice(0, 280),
      };
    });
  }, CONSENT_BANNER_CSS_SELECTORS);

  for (const meta of iframeMeta) {
    if (meta.skip || !meta.src) continue;
    if (isCrossOriginFrameUrl(pageUrl, meta.src)) {
      const fo = originOf(meta.src) || meta.src;
      if (seenCrossOrigins.has(fo)) continue;
      seenCrossOrigins.add(fo);
      out.push({
        ruleId: "custom-iframe-cross-origin-untested",
        wcag: "4.1.2",
        description:
          `Untested third-party embed: cross-origin iframe from ${fo} cannot be audited by this scanner (browser same-origin policy).` +
          ` Review the vendor’s accessibility documentation / VPAT and test the embed with AT separately.` +
          (meta.title ? ` Host title="${meta.title}".` : " Host iframe also lacks a useful title."),
        severity: "moderate",
        selector: "iframe",
        html: meta.html,
        issueStatus: "needs_review",
        thirdParty: true,
        reproductionSteps: [
          `Open ${pageUrl}`,
          `Locate the iframe pointing at ${meta.src}`,
          "Test the third-party content with keyboard and screen reader; do not treat parent-page axe results as coverage for the embed.",
        ],
      });
    }
  }

  // Same-origin nested documents: light heuristics when Playwright can evaluate the frame.
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    const frameUrl = frame.url();
    if (!isSameOriginFrameUrl(pageUrl, frameUrl)) continue;
    if (!pageOrigin || seenSameOrigin.has(frameUrl)) continue;
    seenSameOrigin.add(frameUrl);
    try {
      const inner = await frame.evaluate(() => {
        const lang = (document.documentElement.getAttribute("lang") || "").trim();
        const title = (document.title || "").trim();
        const main = document.querySelector("main,[role='main']");
        const h1 = document.querySelectorAll("h1").length;
        return { lang, title, hasMain: Boolean(main), h1 };
      });
      if (!inner.lang) {
        out.push({
          ruleId: "custom-iframe-same-origin-lang",
          wcag: "3.1.1",
          description: `Same-origin iframe document missing \`lang\` (${frameUrl}).`,
          severity: "moderate",
          selector: "iframe",
          html: frameUrl.slice(0, 200),
        });
      }
      if (!inner.title) {
        out.push({
          ruleId: "custom-iframe-same-origin-title",
          wcag: "2.4.2",
          description: `Same-origin iframe document has empty \`<title>\` (${frameUrl}).`,
          severity: "moderate",
          selector: "iframe",
          html: frameUrl.slice(0, 200),
        });
      }
      if (!inner.hasMain && inner.h1 === 0) {
        out.push({
          ruleId: "custom-iframe-same-origin-structure",
          wcag: "1.3.1",
          description: `Same-origin iframe lacks obvious main landmark and h1 (${frameUrl}) — review structure for AT users.`,
          severity: "minor",
          selector: "iframe",
          issueStatus: "needs_review",
          html: frameUrl.slice(0, 200),
        });
      }
    } catch {
      /* detached / navigated */
    }
  }

  return out;
}
