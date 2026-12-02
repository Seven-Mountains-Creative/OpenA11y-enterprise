import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CONSENT_ACCEPT_CSS_SELECTORS,
  isConsentAcceptLabel,
  consentTextLooksLikeBanner,
  selectorSafeForConsentDomCheck,
} from "./consent-banner.js";

describe("selectorSafeForConsentDomCheck", () => {
  it("rejects bare tag selectors that would match the wrong first node", () => {
    assert.equal(selectorSafeForConsentDomCheck("svg"), false);
    assert.equal(selectorSafeForConsentDomCheck("iframe"), false);
    assert.equal(selectorSafeForConsentDomCheck("img"), false);
  });

  it("accepts specific selectors", () => {
    assert.equal(selectorSafeForConsentDomCheck("#CookiebotWidget svg"), true);
    assert.equal(selectorSafeForConsentDomCheck(".ot-sdk-container > button"), true);
    assert.equal(selectorSafeForConsentDomCheck(".leading-\\[1\\.1\\]"), true);
  });
});

describe("consent Accept label helpers", () => {
  it("prefers Accept / Allow labels and rejects Reject-only labels", () => {
    assert.equal(isConsentAcceptLabel("Accept all"), true);
    assert.equal(isConsentAcceptLabel("Allow all"), true);
    assert.equal(isConsentAcceptLabel("I agree"), true);
    assert.equal(isConsentAcceptLabel("Agree and continue"), true);
    assert.equal(isConsentAcceptLabel("Reject all"), false);
    assert.equal(isConsentAcceptLabel("Deny"), false);
  });

  it("ships a non-empty vendor Accept CSS list", () => {
    assert.ok(CONSENT_ACCEPT_CSS_SELECTORS.includes("onetrust-accept"));
    assert.ok(CONSENT_ACCEPT_CSS_SELECTORS.includes("CybotCookiebot"));
    assert.ok(CONSENT_ACCEPT_CSS_SELECTORS.includes("qc-cmp2") || CONSENT_ACCEPT_CSS_SELECTORS.includes("truste"));
  });

  it("detects first-party privacy/cookie dialog copy", () => {
    assert.equal(
      consentTextLooksLikeBanner(
        "PRIVACY AND COOKIES, GDPR\nYour privacy choices\nAccept all\nReject all"
      ),
      true
    );
    assert.equal(consentTextLooksLikeBanner("Browse half-price dining certificates"), false);
  });
});
