import {
  BRAND_COLORS,
  BRAND_LOGOS,
  ORG_BRAND,
  PRODUCT_BRAND,
} from "@global-wcag/shared";

/** Product naming for the OpenA11y scanner surface (re-exports shared brand). */
export const BRAND = {
  name: PRODUCT_BRAND.name,
  short: PRODUCT_BRAND.short,
  tagline: PRODUCT_BRAND.tagline,
  description:
    "Crawl sites, run axe-core and extensible checks in real browsers, and triage findings for sales and ops.",
  github: "https://github.com/your-org/open-a11y-crawler",
  license: "MIT",
} as const;

/** Seven Mountains Media — official colors + logo paths from `@global-wcag/shared`. */
export const ORG = {
  name: ORG_BRAND.name,
  media: ORG_BRAND.name,
  short: ORG_BRAND.short,
  initials: ORG_BRAND.initials,
  provisional: false as const,
  green: BRAND_COLORS.green,
  purple: BRAND_COLORS.purple,
  white: BRAND_COLORS.white,
  black: BRAND_COLORS.black,
  logos: {
    wordmarkWhite: BRAND_LOGOS.wordmarkWhite,
    markGreen: BRAND_LOGOS.markGreen,
  },
} as const;

export { BRAND_COLORS, BRAND_LOGOS, ORG_BRAND, PRODUCT_BRAND };
