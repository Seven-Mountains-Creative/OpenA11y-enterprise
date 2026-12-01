import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertSafeScanUrl,
  isBlockedHostname,
  isBlockedIpv4,
  isBlockedIpv6,
  SsrfBlockedError,
} from "./ssrf.js";

describe("SSRF IP policy", () => {
  it("blocks loopback and private IPv4", () => {
    assert.equal(isBlockedIpv4("127.0.0.1"), true);
    assert.equal(isBlockedIpv4("10.0.0.5"), true);
    assert.equal(isBlockedIpv4("192.168.1.1"), true);
    assert.equal(isBlockedIpv4("172.16.0.1"), true);
    assert.equal(isBlockedIpv4("169.254.169.254"), true);
    assert.equal(isBlockedIpv4("8.8.8.8"), false);
  });

  it("blocks IPv6 loopback and ULA", () => {
    assert.equal(isBlockedIpv6("::1"), true);
    assert.equal(isBlockedIpv6("fd12::1"), true);
    assert.equal(isBlockedIpv6("fe80::1"), true);
  });

  it("blocks localhost hostnames", () => {
    assert.equal(isBlockedHostname("localhost"), true);
    assert.equal(isBlockedHostname("foo.localhost"), true);
    assert.equal(isBlockedHostname("metadata.google.internal"), true);
    assert.equal(isBlockedHostname("example.com"), false);
  });
});

describe("assertSafeScanUrl", () => {
  it("rejects non-http schemes and credentials", async () => {
    await assert.rejects(() => assertSafeScanUrl("file:///etc/passwd"), SsrfBlockedError);
    await assert.rejects(() => assertSafeScanUrl("https://user:pass@example.com/"), SsrfBlockedError);
  });

  it("rejects localhost without DNS", async () => {
    await assert.rejects(() => assertSafeScanUrl("http://127.0.0.1/"), SsrfBlockedError);
    await assert.rejects(() => assertSafeScanUrl("http://localhost/"), SsrfBlockedError);
  });

  it("allows a public hostname (DNS required)", async () => {
    const href = await assertSafeScanUrl("https://example.com/path");
    assert.match(href, /^https:\/\/example\.com\/path$/);
  });
});
