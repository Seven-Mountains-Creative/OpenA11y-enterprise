import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/** Autoplay, marquee, timed content hints. */
export async function runTimeMotionMediaChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate(() => {
    const out: CustomFinding[] = [];

    document.querySelectorAll("video[autoplay], audio[autoplay]").forEach((el, idx) => {
      if (idx > 40) return;
      out.push({
        ruleId: "custom-media-autoplay",
        wcag: "1.4.2",
        description: `\`<${el.tagName.toLowerCase()} autoplay>\` — verify easy audio/video control (1.4.2) and pause/stop for moving content (2.2.2) where applicable.`,
        severity: "moderate",
        selector: el.tagName.toLowerCase(),
        html: el.outerHTML.slice(0, 280),
      });
    });

    const marquee = document.querySelectorAll("marquee, blink");
    if (marquee.length) {
      out.push({
        ruleId: "custom-marquee-blink",
        wcag: "2.2.2",
        description: "Deprecated `<marquee>` or `<blink>` detected — review pause/stop/hide and distraction (2.2.2 / 2.3.1).",
        severity: "serious",
        selector: "marquee, blink",
      });
    }

    document.querySelectorAll("video").forEach((v, idx) => {
      if (idx > 40) return;
      const tracks = v.querySelectorAll("track[kind='captions'], track[kind='subtitles']");
      if (tracks.length === 0 && v.querySelector("source[src]")) {
        out.push({
          ruleId: "custom-video-no-caption-track",
          wcag: "1.2.2",
          description:
            "`<video>` with sources but no `<track kind=\"captions\"|\"subtitles\">` — confirm captions exist or media is exempt.",
          severity: "moderate",
          selector: "video",
          html: v.outerHTML.slice(0, 320),
        });
      }
    });

    return out;
  });
}
