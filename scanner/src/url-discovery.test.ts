import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  highValuePageScore,
  prioritizeHighValueUrls,
  sitemapDiscoveryBudget,
} from "./url-discovery.js";

describe("sitemapDiscoveryBudget", () => {
  it("keeps sales-sized budgets tiny", () => {
    const b = sitemapDiscoveryBudget(5);
    assert.equal(b.maxSitemapDocuments, 6);
    assert.ok(b.maxPageUrls <= 40);
    assert.ok(b.maxQueue <= 40);
  });

  it("allows deep comprehensive crawls", () => {
    const b = sitemapDiscoveryBudget(150);
    assert.equal(b.maxSitemapDocuments, 120);
    assert.ok(b.maxQueue >= 400);
  });

  it("widens city-scale INTERNAL_DEEP budgets without touching QUICK", () => {
    const quick = sitemapDiscoveryBudget(5);
    assert.equal(quick.maxSitemapDocuments, 6);
    const city = sitemapDiscoveryBudget(350);
    assert.equal(city.maxSitemapDocuments, 200);
    assert.ok(city.maxPageUrls >= 2000);
    assert.ok(city.maxQueue >= 2000);
  });
});

describe("prioritizeHighValueUrls", () => {
  it("puts seed/home and contact ahead of product/blog noise", () => {
    const seed = "https://example.com/";
    const ordered = prioritizeHighValueUrls(
      [
        "https://example.com/blog/post-99",
        "https://example.com/product/sku-1",
        "https://example.com/contact",
        "https://example.com/about",
        seed,
      ],
      seed
    );
    assert.equal(ordered[0], seed);
    assert.ok(ordered.indexOf("https://example.com/contact") < ordered.indexOf("https://example.com/blog/post-99"));
    assert.ok(ordered.indexOf("https://example.com/about") < ordered.indexOf("https://example.com/product/sku-1"));
  });

  it("scores high-value paths above deep templates", () => {
    assert.ok(
      highValuePageScore("https://example.com/services") >
        highValuePageScore("https://example.com/blog/a/b/c")
    );
  });
});
