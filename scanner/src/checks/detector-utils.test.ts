import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  altsAreRedundant,
  emptyAltAppearsContentSized,
  findAccesskeyCollisions,
  findAmbiguousSameTextLinks,
  findDuplicateAdjacentNames,
  headingLevelsHaveSkip,
  isEmptyHeadingText,
  isSuspiciousAltText,
  isSuspiciousLinkText,
  isValidLangTag,
  normalizeAccessibleText,
} from "./detector-utils.js";

describe("normalizeAccessibleText", () => {
  it("collapses whitespace and lowercases", () => {
    assert.equal(normalizeAccessibleText("  Click   HERE "), "click here");
  });
});

describe("isSuspiciousLinkText", () => {
  it("flags classic WAVE-like phrases", () => {
    assert.equal(isSuspiciousLinkText("Click here"), true);
    assert.equal(isSuspiciousLinkText("read more"), true);
    assert.equal(isSuspiciousLinkText("Learn More"), true);
    assert.equal(isSuspiciousLinkText("more info"), true);
  });
  it("allows descriptive link text", () => {
    assert.equal(isSuspiciousLinkText("Download the 2024 annual report"), false);
    assert.equal(isSuspiciousLinkText("Contact sales"), false);
  });
});

describe("isValidLangTag", () => {
  it("accepts common BCP 47 tags", () => {
    assert.equal(isValidLangTag("en"), true);
    assert.equal(isValidLangTag("en-US"), true);
    assert.equal(isValidLangTag("zh-Hans"), true);
  });
  it("rejects empty and placeholders", () => {
    assert.equal(isValidLangTag(""), false);
    assert.equal(isValidLangTag("   "), false);
    assert.equal(isValidLangTag("null"), false);
    assert.equal(isValidLangTag("123"), false);
    assert.equal(isValidLangTag("e"), false);
  });
});

describe("isSuspiciousAltText", () => {
  it("flags filenames and placeholders", () => {
    assert.equal(isSuspiciousAltText("IMG_4021.jpg"), true);
    assert.equal(isSuspiciousAltText("image"), true);
    assert.equal(isSuspiciousAltText("spacer"), true);
    assert.equal(isSuspiciousAltText("A red bicycle parked by a cafe"), false);
  });
});

describe("altsAreRedundant", () => {
  it("detects exact and near-duplicate adjacent text", () => {
    assert.equal(altsAreRedundant("Team photo", "Team photo"), true);
    assert.equal(altsAreRedundant("Photo of our office", "our office"), true);
    assert.equal(altsAreRedundant("Chart of Q3 revenue", "Next section"), false);
  });
});

describe("findAccesskeyCollisions", () => {
  it("returns all members of colliding keys", () => {
    const hits = findAccesskeyCollisions([
      { key: "s", selectorHint: "a", html: "<a accesskey=s>" },
      { key: "S", selectorHint: "button", html: "<button accesskey=S>" },
      { key: "x", selectorHint: "a", html: "<a accesskey=x>" },
    ]);
    assert.equal(hits.length, 2);
    assert.ok(hits.every((h) => normalizeAccessibleText(h.key) === "s"));
  });
});

describe("findAmbiguousSameTextLinks", () => {
  it("flags same text with different URLs", () => {
    const r = findAmbiguousSameTextLinks([
      { text: "Products", href: "https://ex.com/a" },
      { text: "Products", href: "https://ex.com/b" },
      { text: "About", href: "https://ex.com/about" },
    ]);
    assert.equal(r.length, 1);
    assert.equal(r[0].text, "products");
    assert.equal(r[0].hrefs.length, 2);
  });
});

describe("findDuplicateAdjacentNames", () => {
  it("detects adjacent same names within gap", () => {
    const d = findDuplicateAdjacentNames([
      { name: "Edit", tag: "button", index: 0 },
      { name: "Edit", tag: "button", index: 1 },
      { name: "Delete", tag: "button", index: 5 },
    ]);
    assert.equal(d.length, 1);
    assert.equal(d[0].name, "edit");
  });
});

describe("heading helpers", () => {
  it("detects skips and empty headings", () => {
    assert.deepEqual(headingLevelsHaveSkip([1, 2, 4]), { from: 2, to: 4 });
    assert.equal(headingLevelsHaveSkip([1, 2, 3]), null);
    assert.equal(isEmptyHeadingText("  "), true);
    assert.equal(isEmptyHeadingText("Intro"), false);
  });
});

describe("emptyAltAppearsContentSized", () => {
  it("uses area heuristic", () => {
    assert.equal(emptyAltAppearsContentSized(100, 100), true);
    assert.equal(emptyAltAppearsContentSized(40, 40), false);
    assert.equal(emptyAltAppearsContentSized(80, 40), false);
  });
});
