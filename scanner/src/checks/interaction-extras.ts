import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import { findAccesskeyCollisions } from "./detector-utils.js";
import type { CustomFinding } from "./types.js";

/**
 * Autofocus abuse, accesskey collisions, device-dependent handlers,
 * object/embed/applet alternatives, audio tracks.
 */
export async function runInteractionExtraChecks(page: Page): Promise<CustomFinding[]> {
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

    const autofocus: Array<{ html: string; tag: string }> = [];
    document.querySelectorAll("[autofocus]").forEach((el, idx) => {
      if (idx > 20) return;
      if (inConsent(el)) return;
      autofocus.push({ html: el.outerHTML.slice(0, 260), tag: el.tagName.toLowerCase() });
    });

    const accesskeys: Array<{ key: string; selectorHint: string; html: string }> = [];
    document.querySelectorAll("[accesskey]").forEach((el, idx) => {
      if (idx > 80) return;
      if (inConsent(el)) return;
      const key = (el.getAttribute("accesskey") || "").trim();
      if (!key) return;
      accesskeys.push({
        key,
        selectorHint: el.tagName.toLowerCase(),
        html: el.outerHTML.slice(0, 220),
      });
    });

    const mouseOnly: Array<{ html: string }> = [];
    document
      .querySelectorAll("[onmouseover], [onmouseout], [onmousemove], [ondblclick]")
      .forEach((el, idx) => {
        if (idx > 60) return;
        if (inConsent(el) || !visible(el)) return;
        const hasKeyboard =
          el.hasAttribute("onkeydown") ||
          el.hasAttribute("onkeyup") ||
          el.hasAttribute("onkeypress") ||
          el.hasAttribute("onclick") ||
          el.matches("a[href], button, input, select, textarea, [tabindex]");
        if (!hasKeyboard) {
          mouseOnly.push({ html: el.outerHTML.slice(0, 260) });
        }
      });

    const embeds: Array<{ tag: string; html: string; hasFallback: boolean }> = [];
    document.querySelectorAll("object, embed, applet").forEach((el, idx) => {
      if (idx > 40) return;
      if (inConsent(el)) return;
      let hasFallback = false;
      if (el.tagName === "OBJECT") {
        const text = (el.textContent || "").replace(/\s+/g, " ").trim();
        hasFallback = text.length > 0 || Boolean(el.querySelector("a[href], img[alt], p"));
      }
      const title = (el.getAttribute("title") || "").trim();
      const aria =
        (el.getAttribute("aria-label") || "").trim() ||
        (el.getAttribute("aria-labelledby") || "").trim();
      embeds.push({
        tag: el.tagName.toLowerCase(),
        html: el.outerHTML.slice(0, 280),
        hasFallback: hasFallback || Boolean(title || aria),
      });
    });

    const audio: Array<{ html: string; hasTrack: boolean }> = [];
    document.querySelectorAll("audio").forEach((a, idx) => {
      if (idx > 30) return;
      if (inConsent(a)) return;
      const tracks = a.querySelectorAll(
        "track[kind='captions'], track[kind='subtitles'], track[kind='descriptions']"
      );
      audio.push({ html: a.outerHTML.slice(0, 280), hasTrack: tracks.length > 0 });
    });

    const jumpMenus: Array<{ html: string }> = [];
    document.querySelectorAll("select[onchange], select[oninput]").forEach((sel, idx) => {
      if (idx > 30) return;
      if (inConsent(sel)) return;
      jumpMenus.push({ html: sel.outerHTML.slice(0, 260) });
    });

    const accesskeyPresence = accesskeys.length;

    return { autofocus, accesskeys, mouseOnly, embeds, audio, jumpMenus, accesskeyPresence };
  }, CONSENT_BANNER_CSS_SELECTORS);

  const out: CustomFinding[] = [];

  for (const a of snap.autofocus.slice(0, 10)) {
    out.push({
      ruleId: "custom-autofocus",
      wcag: "2.4.3",
      description: `\`autofocus\` on \`<${a.tag}>\` — can disorient keyboard/AT users and steal focus (autofocus abuse heuristic).`,
      severity: "moderate",
      selector: "[autofocus]",
      html: a.html,
      issueStatus: "needs_review",
    });
  }

  if (snap.accesskeyPresence > 0) {
    // Presence alert (WAVE accesskey) — collisions are separate
    out.push({
      ruleId: "custom-accesskey-present",
      wcag: "2.4.1",
      description: `Page uses \`accesskey\` on ${snap.accesskeyPresence} control(s) — accesskeys often conflict with browser/AT shortcuts (WAVE accesskey alert).`,
      severity: "minor",
      issueStatus: "needs_review",
    });
  }

  const collisions = findAccesskeyCollisions(snap.accesskeys);
  const seenKeys = new Set<string>();
  for (const c of collisions) {
    const k = c.key.toLowerCase();
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    out.push({
      ruleId: "custom-accesskey-collision",
      wcag: "2.4.1",
      description: `Duplicate \`accesskey="${c.key}"\` on multiple controls — only one will work predictably.`,
      severity: "moderate",
      selector: "[accesskey]",
      html: c.html,
    });
  }

  for (const m of snap.mouseOnly.slice(0, 30)) {
    out.push({
      ruleId: "custom-mouse-only-handler",
      wcag: "2.1.1",
      description:
        "Element uses mouse-only event handler attributes without an obvious keyboard equivalent (WAVE event_handler alert).",
      severity: "moderate",
      html: m.html,
      issueStatus: "needs_review",
    });
  }

  for (const e of snap.embeds) {
    if (e.hasFallback) continue;
    out.push({
      ruleId:
        e.tag === "applet" ? "custom-applet-no-alternative" : "custom-object-embed-no-alternative",
      wcag: "1.1.1",
      description: `\`<${e.tag}>\` without detectable text alternative / fallback content (WAVE applet/plugin heuristic).`,
      severity: "moderate",
      selector: e.tag,
      html: e.html,
      issueStatus: "needs_review",
    });
  }

  for (const a of snap.audio) {
    if (a.hasTrack) continue;
    out.push({
      ruleId: "custom-audio-no-track",
      wcag: "1.2.1",
      description:
        "`<audio>` without `<track kind=\"captions|subtitles|descriptions\">` — confirm a transcript or captions exist (DOM-detectable only).",
      severity: "moderate",
      selector: "audio",
      html: a.html,
      issueStatus: "needs_review",
    });
  }

  for (const j of snap.jumpMenus.slice(0, 20)) {
    out.push({
      ruleId: "custom-select-jump-menu",
      wcag: "3.2.2",
      description:
        "`<select>` with inline onchange/oninput — may navigate or submit on change without a separate activate control (WAVE javascript_jumpmenu).",
      severity: "moderate",
      selector: "select",
      html: j.html,
      issueStatus: "needs_review",
    });
  }

  return out;
}
