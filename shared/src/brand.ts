/**
 * Seven Mountains Media (7MM) + OpenA11y product brand — single source for
 * dashboard, reporting PDFs, and email HTML. Keep env overrides thin.
 */
export const BRAND_COLORS = {
  green: "#145629",
  purple: "#62408e",
  white: "#ffffff",
  black: "#000000",
  /** Lifted green for highlights on dark UI */
  greenLift: "#2e8c4e",
  paper: "#f4f7f5",
  ink: "#101612",
  muted: "#3d4f48",
} as const;

export const ORG_BRAND = {
  name: "Seven Mountains Media",
  short: "Seven Mountains",
  initials: "7MM",
  creative: "Seven Mountains Creative",
} as const;

export const PRODUCT_BRAND = {
  name: "OpenA11y Crawler",
  short: "OpenA11y",
  tagline: "Accessibility scanning for Seven Mountains Media",
} as const;

/** Public dashboard paths (Vite `public/`). */
export const BRAND_LOGOS = {
  wordmarkWhite: "/brand/seven-mountains-wordmark-white.webp",
  markGreen: "/brand/seven-mountains-mark-green.webp",
} as const;

type EnvBag = Record<string, string | undefined>;

function defaultEnv(): EnvBag {
  try {
    return typeof process !== "undefined" ? (process.env as EnvBag) : {};
  } catch {
    return {};
  }
}

export function resolveReportOrgName(env: EnvBag = defaultEnv()): string {
  return (env.REPORT_ORG_NAME?.trim() || ORG_BRAND.name).slice(0, 120);
}

export function resolveReportBrandName(env: EnvBag = defaultEnv()): string {
  return (env.REPORT_BRAND_NAME?.trim() || `${PRODUCT_BRAND.short} · ${ORG_BRAND.short}`).slice(0, 120);
}

export function resolveSmtpFrom(env: EnvBag = defaultEnv()): string {
  return env.SMTP_FROM?.trim() || "scans@sevenmountains.media";
}
