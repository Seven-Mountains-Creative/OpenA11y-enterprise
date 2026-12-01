import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createPleskClient } from "./factory.js";
import { filterDomains, MockPleskClient } from "./mock-client.js";
import { encryptSecret, decryptSecret } from "./crypto.js";

describe("MockPleskClient", () => {
  it("reports mock mode and returns synthetic domains", async () => {
    const client = new MockPleskClient({
      apiBaseUrl: "https://mock.invalid",
      authMethod: "API_KEY",
      credentials: { apiKey: "unused" },
      useMock: true,
    });
    const health = await client.health();
    assert.equal(health.mode, "mock");
    assert.match(health.message, /MOCK/i);
    const domains = await client.listDomains();
    assert.ok(domains.length >= 3);
    assert.ok(domains.some((d) => d.isAlias));
    assert.ok(domains.some((d) => d.hostingStatus === "SUSPENDED"));
  });

  it("factory uses mock when useMock", () => {
    const c = createPleskClient({
      apiBaseUrl: "https://x",
      authMethod: "API_KEY",
      credentials: { apiKey: "k" },
      useMock: true,
    });
    assert.equal(c.mode, "mock");
  });
});

describe("filterDomains", () => {
  it("applies include/exclude", () => {
    const rows = [
      { externalId: "1", name: "a.test", isAlias: false, hostingStatus: "ACTIVE" as const },
      { externalId: "2", name: "b.test", isAlias: false, hostingStatus: "ACTIVE" as const },
    ];
    assert.equal(filterDomains(rows, ["a.test"], []).length, 1);
    assert.equal(filterDomains(rows, undefined, ["b.test"]).length, 1);
  });
});

describe("credential crypto", () => {
  it("round-trips secrets", () => {
    const key = "unit-test-credentials-encryption-key!";
    const blob = encryptSecret(JSON.stringify({ apiKey: "secret" }), key);
    assert.notEqual(blob.includes("secret"), true);
    const plain = decryptSecret(blob, key);
    assert.equal(JSON.parse(plain).apiKey, "secret");
  });
});
