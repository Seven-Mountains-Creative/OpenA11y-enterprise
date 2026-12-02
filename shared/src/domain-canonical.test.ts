import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canonicalizeDomain,
  canonicalizeDomainKey,
  canonicalizeWebsiteOrigin,
  domainLookupHosts,
  stripWww,
} from "./domain-canonical.js";

describe("canonicalizeDomain", () => {
  it("lowercases, strips www, and drops path/query", () => {
    const c = canonicalizeDomain("HTTPS://WWW.Example.COM/path?q=1#hash");
    assert.deepEqual(c, { domainKey: "example.com", origin: "https://example.com" });
  });

  it("accepts bare hosts and trailing dots", () => {
    assert.equal(canonicalizeDomainKey("Example.COM."), "example.com");
    assert.equal(canonicalizeWebsiteOrigin("example.com/"), "https://example.com");
  });

  it("keeps non-www subdomains distinct", () => {
    assert.equal(canonicalizeDomainKey("https://blog.example.com/a"), "blog.example.com");
    assert.equal(canonicalizeDomainKey("https://www.blog.example.com"), "blog.example.com");
  });

  it("treats http and https as the same domain key", () => {
    assert.equal(canonicalizeDomainKey("http://www.acme.io/x"), "acme.io");
    assert.equal(canonicalizeDomainKey("https://acme.io"), "acme.io");
  });

  it("returns null for empty / invalid input", () => {
    assert.equal(canonicalizeDomain(""), null);
    assert.equal(canonicalizeDomain("   "), null);
    assert.equal(canonicalizeDomain("not a url :::"), null);
  });
});

describe("stripWww / domainLookupHosts", () => {
  it("strips only a leading www label", () => {
    assert.equal(stripWww("WWW.Example.com"), "Example.com");
    assert.equal(stripWww("www.www.example.com"), "www.example.com");
  });

  it("lists apex + www lookup hosts for matching legacy rows", () => {
    assert.deepEqual(domainLookupHosts("example.com"), ["example.com", "www.example.com"]);
  });
});

describe("grouping helper", () => {
  it("groups URL variants under one key", () => {
    const urls = [
      "https://www.example.com/a",
      "http://Example.com/b",
      "https://example.com",
      "https://blog.example.com",
    ];
    const groups = new Map<string, string[]>();
    for (const u of urls) {
      const key = canonicalizeDomainKey(u)!;
      const list = groups.get(key) ?? [];
      list.push(u);
      groups.set(key, list);
    }
    assert.equal(groups.get("example.com")?.length, 3);
    assert.equal(groups.get("blog.example.com")?.length, 1);
  });
});
