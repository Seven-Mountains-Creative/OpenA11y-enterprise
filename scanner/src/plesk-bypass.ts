import type { Page } from "playwright";
import type { ScanProgressFn } from "./progress.js";

/**
 * Plesk “technical domain only” staging page — blocks real content until the user continues.
 * Selectors match Plesk’s default markup (`#warning`, `#onContinue`, `#dontShowCheck`).
 */
export async function dismissPleskInterstitialIfPresent(
  page: Page,
  log: ScanProgressFn,
  opts: { enabled: boolean; trustCheckbox: boolean }
): Promise<void> {
  if (!opts.enabled) {
    return;
  }
  try {
    const warningRoot = page.locator("#warning");
    if ((await warningRoot.count()) === 0) {
      return;
    }
    const continueBtn = page.locator("#onContinue");
    if ((await continueBtn.count()) === 0) {
      return;
    }
    const bodySample = (await page.locator("body").innerText().catch(() => "")).slice(0, 2000);
    if (!/technical domain|Continue to website|plesk\.page/i.test(bodySample)) {
      return;
    }

    log({
      phase: "navigate",
      message:
        "Plesk technical-domain interstitial detected — marking trusted (optional) and clicking Continue…",
      at: new Date().toISOString(),
    });

    if (opts.trustCheckbox) {
      const trust = page.locator("#dontShowCheck");
      if ((await trust.count()) > 0) {
        await trust.first().check({ force: true }).catch(async () => {
          await trust.first().click({ force: true }).catch(() => {});
        });
      }
    }

    await continueBtn.first().click({ timeout: 12_000 });

    await page.locator("#warning").waitFor({ state: "detached", timeout: 25_000 }).catch(() => {});
    await page.waitForLoadState("domcontentloaded", { timeout: 15_000 }).catch(() => {});

    log({
      phase: "navigate",
      message: `Plesk interstitial cleared. Current URL: ${page.url()}`,
      at: new Date().toISOString(),
    });
  } catch (e) {
    log({
      phase: "navigate",
      message: `Plesk bypass did not complete: ${e instanceof Error ? e.message : String(e)}`,
      at: new Date().toISOString(),
    });
  }
}
