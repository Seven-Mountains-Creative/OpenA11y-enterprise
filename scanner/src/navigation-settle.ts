import type { Frame, Page } from "playwright";
import type { ScanProgressFn } from "./progress.js";

/** Playwright / Chromium errors when the page navigates during evaluate / axe. */
export function isDestroyedExecutionContextError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /execution context was destroyed|most likely because of a navigation|target (?:page|context|closed)|frame was detached|cannot find context with specified id/i.test(
    msg
  );
}

export type SettleOptions = {
  /** How long the main frame must stay quiet after the last navigation. Default 750ms. */
  quietMs?: number;
  /** Cap for waiting on quiet + load. Default 8s. */
  maxMs?: number;
  waitUntil?: "commit" | "domcontentloaded" | "load" | "networkidle";
};

/**
 * Wait until the main frame has finished loading and had no further navigations
 * for `quietMs`. Used after goto/reload and after consent Accept (UCPF-style
 * delayed reloads with `?_ucpf=` / `#ucpf_c=`).
 */
export async function settleMainFrame(page: Page, opts: SettleOptions = {}): Promise<void> {
  const quietMs = Math.max(100, opts.quietMs ?? 750);
  const maxMs = Math.max(quietMs + 200, opts.maxMs ?? 8_000);
  // `waitForLoadState` has no `commit`; treat it like the earliest settle we can observe.
  const waitUntil =
    opts.waitUntil === "commit" || !opts.waitUntil ? "domcontentloaded" : opts.waitUntil;
  const deadline = Date.now() + maxMs;

  await page.waitForLoadState(waitUntil, { timeout: Math.min(maxMs, 20_000) }).catch(() => {});

  let lastNavAt = Date.now();
  const onNav = (frame: Frame) => {
    if (frame === page.mainFrame()) lastNavAt = Date.now();
  };
  page.on("framenavigated", onNav);
  try {
    while (Date.now() < deadline) {
      const quietFor = Date.now() - lastNavAt;
      if (quietFor >= quietMs) break;
      const sleep = Math.min(150, Math.max(40, quietMs - quietFor + 10));
      await page.waitForTimeout(sleep);
    }
    await page.waitForLoadState(waitUntil, { timeout: 8_000 }).catch(() => {});
  } finally {
    page.off("framenavigated", onNav);
  }
}

export type MainFrameNavWatch = {
  /** Resolves true if a main-frame navigation occurred before timeout/cancel. */
  promise: Promise<boolean>;
  /** Stop listening early (e.g. Accept was not clicked). */
  cancel: () => void;
};

/**
 * Start watching for a main-frame navigation. Resolves true if one occurs within
 * `timeoutMs`, otherwise false. Call before or immediately after an action that
 * may trigger a delayed reload (cookie Accept).
 */
export function watchMainFrameNavigation(page: Page, timeoutMs = 6_500): MainFrameNavWatch {
  let settled = false;
  let finish: (hit: boolean) => void = () => {};
  const promise = new Promise<boolean>((resolve) => {
    finish = (hit: boolean) => {
      if (settled) return;
      settled = true;
      page.off("framenavigated", onNav);
      clearTimeout(timer);
      resolve(hit);
    };
  });
  const onNav = (frame: Frame) => {
    if (frame === page.mainFrame()) finish(true);
  };
  const timer = setTimeout(() => finish(false), Math.max(500, timeoutMs));
  page.on("framenavigated", onNav);
  return {
    promise,
    cancel: () => finish(false),
  };
}

/**
 * After consent Accept, wait out a possible CMP reload then quiet-settle.
 */
export async function settleAfterPossibleConsentNavigation(
  page: Page,
  navWatch: Promise<boolean>,
  log?: ScanProgressFn
): Promise<void> {
  const navigated = await navWatch;
  if (navigated) {
    log?.({
      phase: "navigate",
      message: `Post-consent navigation detected — settling on ${page.url()}…`,
      at: new Date().toISOString(),
    });
    await settleMainFrame(page, { quietMs: 900, maxMs: 12_000 });
  } else {
    await settleMainFrame(page, { quietMs: 500, maxMs: 3_000 });
  }
}

/**
 * Run `fn`; on destroyed-context / mid-scan navigation, settle on the final URL and retry once.
 */
export async function withDestroyedContextRetry<T>(
  page: Page,
  log: ScanProgressFn,
  label: string,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (!isDestroyedExecutionContextError(e)) throw e;
    const msg = e instanceof Error ? e.message : String(e);
    log({
      phase: "navigate",
      message: `${label}: execution context lost (${msg}). Retrying once on ${page.url()}…`,
      at: new Date().toISOString(),
    });
    await settleMainFrame(page, { quietMs: 900, maxMs: 12_000 });
    return await fn();
  }
}
