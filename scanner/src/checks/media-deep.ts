import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import { looksLikeTranscriptLink } from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

/**
 * Deeper media automation: video without track, audio without nearby transcript,
 * autoplay (including muted). Complements time-motion-media / interaction-extras.
 * INTERNAL_DEEP pack.
 */
export async function runMediaDeepChecks(page: Page): Promise<CustomFinding[]> {
  const snap = await page.evaluate((cmpSel) => {
    const inConsent = (el: Element) => {
      try {
        return Boolean(el.closest(cmpSel));
      } catch {
        return false;
      }
    };

    const transcriptLinks: string[] = [];
    document.querySelectorAll("a[href]").forEach((a, idx) => {
      if (idx > 400) return;
      const text = ((a.textContent || "") + " " + (a.getAttribute("aria-label") || "")).trim();
      const href = a.getAttribute("href") || "";
      transcriptLinks.push(`${text}||${href}`);
    });

    const videos: Array<{
      html: string;
      hasCaptionTrack: boolean;
      hasDescTrack: boolean;
      autoplay: boolean;
      muted: boolean;
      hasControls: boolean;
    }> = [];
    document.querySelectorAll("video").forEach((v, idx) => {
      if (idx > 40 || inConsent(v)) return;
      const tracksCap = v.querySelectorAll("track[kind='captions'], track[kind='subtitles']");
      const tracksDesc = v.querySelectorAll("track[kind='descriptions']");
      videos.push({
        html: v.outerHTML.slice(0, 300),
        hasCaptionTrack: tracksCap.length > 0,
        hasDescTrack: tracksDesc.length > 0,
        autoplay: v.hasAttribute("autoplay"),
        muted: v.hasAttribute("muted") || v.muted === true,
        hasControls: v.hasAttribute("controls"),
      });
    });

    const audios: Array<{
      html: string;
      hasTrack: boolean;
      autoplay: boolean;
      nearbyText: string;
    }> = [];
    document.querySelectorAll("audio").forEach((a, idx) => {
      if (idx > 40 || inConsent(a)) return;
      const tracks = a.querySelectorAll(
        "track[kind='captions'], track[kind='subtitles'], track[kind='descriptions']"
      );
      const parent = a.parentElement;
      const nearby = ((parent?.textContent || "") + " " + (a.getAttribute("aria-label") || ""))
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 400);
      audios.push({
        html: a.outerHTML.slice(0, 280),
        hasTrack: tracks.length > 0,
        autoplay: a.hasAttribute("autoplay"),
        nearbyText: nearby,
      });
    });

    const iframes: Array<{ html: string; src: string }> = [];
    document.querySelectorAll("iframe[src]").forEach((f, idx) => {
      if (idx > 30 || inConsent(f)) return;
      const src = f.getAttribute("src") || "";
      if (/youtube\.com|youtu\.be|vimeo\.com|wistia\.|brightcove\.|dailymotion\./i.test(src)) {
        iframes.push({ html: f.outerHTML.slice(0, 260), src: src.slice(0, 200) });
      }
    });

    return { videos, audios, transcriptLinks, iframes };
  }, CONSENT_BANNER_CSS_SELECTORS);

  const pageHasTranscript = snap.transcriptLinks.some((row) => {
    const [text, href] = row.split("||");
    return looksLikeTranscriptLink(text || "", href || "");
  });

  const out: CustomFinding[] = [];

  for (const v of snap.videos) {
    if (!v.hasCaptionTrack) {
      out.push({
        ruleId: "custom-media-video-no-track",
        wcag: "1.2.2",
        description:
          "`<video>` without `<track kind=\"captions|subtitles\">` — automated flag for missing in-band captions.",
        severity: "serious",
        selector: "video",
        html: v.html,
        issueStatus: "warning",
      });
    }
    if (!v.hasDescTrack) {
      out.push({
        ruleId: "custom-media-video-no-description-track",
        wcag: "1.2.3",
        description:
          "`<video>` without description track — confirm audio description or media alternative (1.2.3/1.2.5).",
        severity: "moderate",
        selector: "video",
        html: v.html,
        issueStatus: "needs_review",
      });
    }
    if (v.autoplay) {
      out.push({
        ruleId: "custom-media-video-autoplay",
        wcag: "1.4.2",
        description: v.muted
          ? "`<video autoplay muted>` — verify pause/stop for moving content (2.2.2); muted reduces 1.4.2 risk but does not remove motion concerns."
          : "`<video autoplay>` without muted — verify immediate audio control (1.4.2) and pause/stop (2.2.2).",
        severity: v.muted ? "moderate" : "serious",
        selector: "video",
        html: v.html,
        issueStatus: v.muted ? "needs_review" : "warning",
      });
    }
    if (v.autoplay && !v.hasControls) {
      out.push({
        ruleId: "custom-media-autoplay-no-controls",
        wcag: "2.2.2",
        description: "Autoplaying video without `controls` attribute — confirm a visible pause/stop mechanism.",
        severity: "serious",
        selector: "video",
        html: v.html,
        issueStatus: "warning",
      });
    }
  }

  for (const a of snap.audios) {
    if (a.autoplay) {
      out.push({
        ruleId: "custom-media-audio-autoplay",
        wcag: "1.4.2",
        description: "`<audio autoplay>` — verify a mechanism to pause/stop and control volume (1.4.2).",
        severity: "serious",
        selector: "audio",
        html: a.html,
        issueStatus: "warning",
      });
    }
    const localTranscript =
      a.hasTrack ||
      looksLikeTranscriptLink(a.nearbyText, "") ||
      /transcript|text\s*version|captions?/i.test(a.nearbyText);
    if (!localTranscript && !pageHasTranscript) {
      out.push({
        ruleId: "custom-media-audio-no-transcript",
        wcag: "1.2.1",
        description:
          "`<audio>` without detectable transcript link/track nearby — no page-level transcript link heuristic matched either.",
        severity: "serious",
        selector: "audio",
        html: a.html,
        issueStatus: "needs_review",
      });
    } else if (!localTranscript && pageHasTranscript) {
      out.push({
        ruleId: "custom-media-audio-transcript-ambiguous",
        wcag: "1.2.1",
        description:
          "`<audio>` has no local transcript cue; a page-level transcript-like link exists — confirm it covers this media.",
        severity: "minor",
        selector: "audio",
        html: a.html,
        issueStatus: "needs_review",
      });
    }
  }

  for (const f of snap.iframes.slice(0, 10)) {
    out.push({
      ruleId: "custom-media-third-party-player",
      wcag: "1.2.2",
      description: `Embedded media player iframe (${f.src}) — captions/descriptions depend on the player; verify CC and keyboard access in the embed.`,
      severity: "moderate",
      selector: "iframe",
      html: f.html,
      issueStatus: "needs_review",
      thirdParty: true,
    });
  }

  return out;
}
