import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canonicalizeDomain,
  canonicalizeDomainKey,
  domainLookupHosts,
} from "@global-wcag/shared";

/**
 * Pure grouping logic mirrored by consolidateDuplicateWebsites —
 * keeps the merge key policy covered without requiring a live DB.
 */
function groupByCanonicalDomain(
  rows: { id: string; domainName: string | null; baseUrl: string }[]
): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    const key =
      canonicalizeDomain(row.domainName ?? "")?.domainKey ??
      canonicalizeDomain(row.baseUrl)?.domainKey;
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(row.id);
    groups.set(key, list);
  }
  return groups;
}

describe("website domain grouping", () => {
  it("collapses www / apex / path / scheme variants into one group", () => {
    const groups = groupByCanonicalDomain([
      { id: "a", domainName: null, baseUrl: "https://www.example.com/page" },
      { id: "b", domainName: "Example.com", baseUrl: "http://example.com/" },
      { id: "c", domainName: "www.example.com", baseUrl: "https://www.example.com" },
      { id: "d", domainName: "blog.example.com", baseUrl: "https://blog.example.com" },
    ]);
    assert.deepEqual(groups.get("example.com")?.sort(), ["a", "b", "c"]);
    assert.deepEqual(groups.get("blog.example.com"), ["d"]);
  });

  it("lookup hosts cover apex and www for findWebsiteByCanonicalDomain", () => {
    const key = canonicalizeDomainKey("https://WWW.Acme.io/x")!;
    assert.equal(key, "acme.io");
    assert.deepEqual(domainLookupHosts(key), ["acme.io", "www.acme.io"]);
  });
});
