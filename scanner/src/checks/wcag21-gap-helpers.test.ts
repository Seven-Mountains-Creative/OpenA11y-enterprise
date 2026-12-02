import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cssSuggestsOrientationLock,
  isSingleCharacterShortcut,
  looksLikeOrientationLockMessage,
  looksLikePathGestureHandler,
  looksLikeStatusChromeClass,
  missingInputPurpose,
  scriptSuggestsMotionActuation,
  suggestAutocompleteToken,
  titleLooksLikeHoverContent,
  visibleLabelInAccessibleName,
} from "./wcag21-gap-helpers.js";

describe("suggestAutocompleteToken / missingInputPurpose (1.3.5)", () => {
  it("infers email/tel/name tokens", () => {
    assert.equal(suggestAutocompleteToken({ type: "email" }), "email");
    assert.equal(suggestAutocompleteToken({ type: "tel" }), "tel");
    assert.equal(suggestAutocompleteToken({ name: "first_name" }), "given-name");
    assert.equal(suggestAutocompleteToken({ id: "userEmail", label: "Email" }), "email");
    assert.equal(suggestAutocompleteToken({ name: "q", type: "search" }), null);
  });

  it("flags personal fields without autocomplete", () => {
    assert.equal(missingInputPurpose({ name: "email", type: "text" }), true);
    assert.equal(missingInputPurpose({ name: "email", autocomplete: "email" }), false);
    assert.equal(missingInputPurpose({ name: "email", autocomplete: "off" }), true);
    assert.equal(
      missingInputPurpose({ name: "shipping-email", autocomplete: "shipping email" }),
      false
    );
    assert.equal(missingInputPurpose({ name: "search", type: "search" }), false);
  });
});

describe("visibleLabelInAccessibleName (2.5.3)", () => {
  it("requires visible words inside the accessible name", () => {
    assert.equal(visibleLabelInAccessibleName("Submit order", "Submit order"), true);
    assert.equal(visibleLabelInAccessibleName("Submit order", "Submit order now"), true);
    assert.equal(visibleLabelInAccessibleName("Submit order", "Continue"), false);
    assert.equal(visibleLabelInAccessibleName("Save", "Save document"), true);
    assert.equal(visibleLabelInAccessibleName("", "Anything"), true);
  });
});

describe("isSingleCharacterShortcut (2.1.4)", () => {
  it("detects bare character shortcuts and rejects modifiers", () => {
    assert.equal(isSingleCharacterShortcut("g"), true);
    assert.equal(isSingleCharacterShortcut("A"), true);
    assert.equal(isSingleCharacterShortcut("ctrl+k"), false);
    assert.equal(isSingleCharacterShortcut("alt+shift+x"), false);
    assert.equal(isSingleCharacterShortcut("Escape"), false);
    assert.equal(isSingleCharacterShortcut(""), false);
  });
});

describe("orientation / motion / hover / status helpers", () => {
  it("flags rotate-device messaging (1.3.4)", () => {
    assert.equal(looksLikeOrientationLockMessage("Please rotate your device"), true);
    assert.equal(looksLikeOrientationLockMessage("Welcome to City Hall"), false);
    assert.equal(cssSuggestsOrientationLock("@media (orientation: portrait){body{display:none}}"), true);
    assert.equal(cssSuggestsOrientationLock("@media (min-width: 600px){body{color:red}}"), false);
  });

  it("flags device motion scripts (2.5.4)", () => {
    assert.equal(
      scriptSuggestsMotionActuation("window.addEventListener('devicemotion', onMotion)"),
      true
    );
    assert.equal(scriptSuggestsMotionActuation("const x = 1"), false);
  });

  it("flags title hover extras and status chrome (1.4.13 / 4.1.3)", () => {
    assert.equal(titleLooksLikeHoverContent("Opens the annual report PDF", "Report"), true);
    assert.equal(titleLooksLikeHoverContent("Report", "Report"), false);
    assert.equal(looksLikeStatusChromeClass("toast toast-success"), true);
    assert.equal(looksLikeStatusChromeClass("card grid"), false);
  });

  it("flags path gesture hints (2.5.1)", () => {
    assert.equal(looksLikePathGestureHandler("ongesturestart"), true);
    assert.equal(looksLikePathGestureHandler("touch-action: none"), true);
    assert.equal(looksLikePathGestureHandler("onclick"), false);
  });
});
