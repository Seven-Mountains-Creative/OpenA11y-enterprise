import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { escapeHtml, sanitizePlainText } from "./sanitize.js";

describe("escapeHtml", () => {
  it("escapes markup characters", () => {
    assert.equal(escapeHtml(`<script>alert("x")</script>`), "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  });
});

describe("sanitizePlainText", () => {
  it("strips controls and truncates", () => {
    assert.equal(sanitizePlainText("a\nb\tc", 3), "a b");
  });
});
