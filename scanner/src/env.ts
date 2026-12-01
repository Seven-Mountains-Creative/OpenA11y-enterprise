/**
 * Fail-closed configuration for the legacy scanner HTTP process.
 * Production (NODE_ENV=production) requires SCANNER_API_KEY unless
 * ENTERPRISE_API_MODE=1 (auth handled by the `api` workspace).
 */
export function assertScannerProcessEnv(): void {
  const nodeEnv = process.env.NODE_ENV ?? "development";
  const isProd = nodeEnv === "production";
  const enterpriseApi = process.env.ENTERPRISE_API_MODE === "1" || process.env.ENTERPRISE_API_MODE === "true";

  if (!isProd) return;

  if (enterpriseApi) {
    // Scanner runs as a library behind `api` / `worker` — no standalone open HTTP surface expected.
    return;
  }

  const key = process.env.SCANNER_API_KEY?.trim();
  if (!key || key.length < 24) {
    throw new Error(
      "Fail-closed: NODE_ENV=production requires SCANNER_API_KEY (min 24 chars) " +
        "or ENTERPRISE_API_MODE=1 when using the api/worker stack."
    );
  }
}
