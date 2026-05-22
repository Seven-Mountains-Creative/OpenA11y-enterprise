import type { BrowserContext } from "playwright";

/**
 * tsx/esbuild `keepNames` injects `__name(fn, "fn")` into serialized `page.evaluate`
 * callbacks. That helper exists only in Node — define it in the page so dev scans work.
 */
export async function installEvaluateNameShim(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const g = globalThis as typeof globalThis & {
      __name?: (target: unknown, value: string) => unknown;
    };
    g.__name = (target, value) => {
      try {
        Object.defineProperty(target, "name", { value, configurable: true });
      } catch {
        /* ignore */
      }
      return target;
    };
  });
}
