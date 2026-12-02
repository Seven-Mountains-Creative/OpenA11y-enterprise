import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SCAN_PRESET_META, isInternalDeepPreset } from "@global-wcag/shared";
import {
  SALES_DEFAULT_PRESET,
  SALES_DEFAULT_STANDARD,
  businessNameFromWebsiteUrl,
  salesCrawlSamplePerPattern,
} from "./sales-defaults.js";

describe("sales-defaults", () => {
  it("defaults to quick AAA sales demo (5-page path)", () => {
    assert.equal(SALES_DEFAULT_PRESET, "QUICK");
    assert.equal(SALES_DEFAULT_STANDARD, "WCAG22_AAA");
    assert.equal(SCAN_PRESET_META.QUICK.maxPages, 5);
    assert.equal(isInternalDeepPreset("QUICK"), false);
    assert.equal(isInternalDeepPreset("INTERNAL_DEEP"), true);
    assert.equal(SCAN_PRESET_META.INTERNAL_DEEP.internalOnly, true);
  });

  it("samples more product/blog templates on comprehensive/internal deep than sales demo", () => {
    assert.equal(salesCrawlSamplePerPattern("COMPREHENSIVE"), 5);
    assert.equal(salesCrawlSamplePerPattern("INTERNAL_DEEP"), 5);
    assert.equal(salesCrawlSamplePerPattern("STANDARD_SALES"), 3);
    assert.equal(salesCrawlSamplePerPattern("QUICK"), 1);
  });

  it("derives business name from hostname", () => {
    assert.equal(businessNameFromWebsiteUrl("https://www.acme-corp.com/path"), "Acme Corp");
    // URL.hostname is lowercased by the platform URL parser.
    assert.equal(businessNameFromWebsiteUrl("https://SevenMountains.io"), "Sevenmountains");
    assert.equal(businessNameFromWebsiteUrl("https://example.com"), "Example");
  });

  it("falls back safely on bad URLs", () => {
    assert.equal(businessNameFromWebsiteUrl("not-a-url"), "Prospect website");
  });
});
