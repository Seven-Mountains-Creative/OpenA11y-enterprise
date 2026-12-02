/**
 * Consent-management / cookie-banner findings are out of scope for sales health
 * scoring and primary barriers. Vendor CMP widgets are not the prospect's page UI.
 *
 * Heuristics stay conservative: only match the finding's own selector/snippet (or an
 * explicit scanner mark), never "near a banner" page content.
 */

const CMP_VENDOR_RE =
  /onetrust|ot-sdk|cybotcookiebot|cybot|cookiebot|cookieyes|cookie-law-info|cookielawinfo|cli-modal|trustarc|truste-consent|quantcast|qc-cmp|osano-cm|termly|klaro|didomi|usercentrics|evidon|sourcepoint|sp_message|iubenda|complianz|cmplz|moove.?gdpr|borlabs-cookie|cky-consent|pandectes|real-cookie-banner|cookieconsent|cc-window|cc-banner|cookie.?notice|cookie.?banner|consent.?banner|consent.?dialog|gdpr.?banner|gdpr.?cookie|ucpf-banner|ucpf-prefs|\bucpf\b/i;

/** First-party privacy/cookie choice chrome (e.g. custom GDPR dialogs). */
const FIRST_PARTY_CONSENT_COPY_RE =
  /privacy\s+and\s+cookies|your\s+privacy\s+choices|nonessential\s+(cookies|technologies)|manage\s+(your\s+)?cookies|cookie\s+settings|we\s+use\s+cookies|this\s+site\s+uses\s+cookies|accept\s+all\s+(cookies|nonessential)|reject\s+all\s+(nonessential\s+)?cookies/i;

/** CSS list used by the scanner for `Element.closest(...)` ancestry checks. */
export const CONSENT_BANNER_CSS_SELECTORS = [
  "#onetrust-banner-sdk",
  "#onetrust-consent-sdk",
  "#onetrust-pc-sdk",
  "#ot-sdk-btn-floating",
  ".ot-sdk-container",
  "#CybotCookiebotDialog",
  "#CybotCookiebotDialogBodyUnderlay",
  "#CookiebotWidget",
  "#CookieConsent",
  "#cookiebot",
  "[id^='Cookiebot']",
  "#cookie-law-info-bar",
  "#cookie-law-info-again",
  ".cli-modal-backdrop",
  ".cc-window",
  ".cc-banner",
  "#moove_gdpr_cookie_info_bar",
  ".moove-gdpr-info-bar-container",
  "#cmplz-cookiebanner-container",
  ".cmplz-cookiebanner",
  "#termly-code-snippet-support",
  "#osano-cm-window",
  ".osano-cm-window",
  "#trustarc-banner-wrapper",
  "#truste-consent-track",
  "#consent_blackbar",
  "#qc-cmp2-container",
  ".qc-cmp2-container",
  "#didomi-host",
  "[id^='sp_message_container']",
  "#usercentrics-root",
  "#iubenda-cs-banner",
  ".iubenda-cs-container",
  "#borlabs-cookie-banner",
  ".cky-consent-container",
  "#cky-consent",
  ".real-cookie-banner",
  "#pandectes-banner",
  "#ucpf-banner",
  "#ucpf-prefs",
  ".ucpf-banner",
  "[class*='cookie-banner']",
  "[class*='cookieBanner']",
  "[id*='cookie-banner']",
  "[id*='cookieBanner']",
  "[class*='consent-banner']",
  "[id*='consent-banner']",
  "[class*='CookieConsent']",
  "[id*='CookieConsent']",
].join(",");

export type ConsentBannerIssueFields = {
  selector?: string;
  elementHtmlSnippet?: string;
  actualBehavior?: string;
  /** Scanner marks CMP-scoped nodes so score/brief can exclude them without re-parsing HTML. */
  thirdParty?: boolean;
  axeRuleId?: string;
  customRuleId?: string;
};

/** 1×1 / invisible helper iframes injected by CMPs and trackers — not prospect page UI. */
export function isCmpHelperIframeHtml(html: string): boolean {
  if (!html || !/<iframe\b/i.test(html)) return false;
  const tinyDim =
    /\b(?:width|height)\s*=\s*["']?1["']?/i.test(html) ||
    /(?:width|height)\s*:\s*1(?:px)?\b/i.test(html);
  if (!tinyDim) return false;
  const hiddenOrParked =
    /visibility\s*:\s*hidden/i.test(html) ||
    /display\s*:\s*none/i.test(html) ||
    /opacity\s*:\s*0(?:\.0+)?\b/i.test(html) ||
    /position\s*:\s*absolute/i.test(html);
  return hiddenOrParked;
}

function blobFor(issue: ConsentBannerIssueFields): string {
  return [issue.selector, issue.elementHtmlSnippet, issue.actualBehavior]
    .filter(Boolean)
    .join("\n");
}

/**
 * True when the finding itself is a known CMP / cookie-banner node (or helper frame).
 * Does not match ordinary page content that merely sits under an open banner.
 */
export function isConsentBannerFinding(issue: ConsentBannerIssueFields): boolean {
  const selector = (issue.selector ?? "").trim();
  const html = issue.elementHtmlSnippet ?? "";
  const blob = blobFor(issue);

  if (CMP_VENDOR_RE.test(blob)) return true;
  if (isCmpHelperIframeHtml(html)) return true;
  if (FIRST_PARTY_CONSENT_COPY_RE.test(blob)) return true;

  // Scanner ancestry mark: only honor when the finding also looks CMP-related,
  // so unrelated third-party embeds are not wiped by a broad flag.
  if (issue.thirdParty === true && CMP_VENDOR_RE.test(`${selector}\n${html}`)) {
    return true;
  }

  // Accept/Reject-all controls that also mention cookie/consent/privacy in the same snippet.
  const acceptRejectControl =
    /\b(accept\s+all|allow\s+all|reject\s+all|agree\s+to\s+all|i\s+agree)\b/i.test(blob) &&
    /\b(cookie|consent|gdpr|privacy|ccpa)\b/i.test(blob);
  if (acceptRejectControl) return true;

  // Generic cookie/consent dialog markup on the element itself (not ancestors).
  const selfConsentUi =
    /\b(role\s*=\s*["']?(?:dialog|alertdialog)|cookie|consent|gdpr|ccpa)\b/i.test(html) &&
    /\b(cookie|consent|gdpr|privacy.?pref|accept.?all|reject.?all|manage.?cookies|privacy\s+choices)\b/i.test(
      html
    );
  if (selfConsentUi && /\b(banner|dialog|popup|overlay|modal|notice|widget)\b/i.test(html)) {
    return true;
  }

  return false;
}
