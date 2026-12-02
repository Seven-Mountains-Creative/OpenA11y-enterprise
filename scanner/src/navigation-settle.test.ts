import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isDestroyedExecutionContextError } from "./navigation-settle.js";
import { canonicalAuditUrl } from "./url-discovery.js";

describe("isDestroyedExecutionContextError", () => {
  it("matches Playwright destroyed-context / navigation messages", () => {
    assert.equal(
      isDestroyedExecutionContextError(
        new Error("page.evaluate: Execution context was destroyed, most likely because of a navigation")
      ),
      true
    );
    assert.equal(
      isDestroyedExecutionContextError(new Error("Target page, context or browser has been closed")),
      true
    );
    assert.equal(isDestroyedExecutionContextError(new Error("Frame was detached")), true);
    assert.equal(isDestroyedExecutionContextError(new Error("Timeout 30000ms exceeded")), false);
    assert.equal(isDestroyedExecutionContextError("net::ERR_CONNECTION_REFUSED"), false);
  });
});

describe("canonicalAuditUrl strips UCPF consent reload tokens", () => {
  it("drops _ucpf query so post-Accept reloads de-dupe to the page", () => {
    const raw =
      "https://orontesyogurt.com/?_ucpf=1796160450962#ucpf_c=eyJzdGF0ZSI6ImFjY2VwdGVkX2FsbCJ9";
    assert.equal(canonicalAuditUrl(raw), "https://orontesyogurt.com/");
  });
});
