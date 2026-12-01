import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { redactForLog } from "./log.js";

describe("redactForLog", () => {
  it("redacts secret-like keys", () => {
    const out = redactForLog({
      password: "secret",
      apiKey: "k",
      email: "a@b.c",
      nested: { refreshToken: "x", ok: 1 },
    }) as Record<string, unknown>;
    assert.equal(out.password, "[REDACTED]");
    assert.equal(out.apiKey, "[REDACTED]");
    assert.equal(out.email, "a@b.c");
    assert.equal((out.nested as Record<string, unknown>).refreshToken, "[REDACTED]");
    assert.equal((out.nested as Record<string, unknown>).ok, 1);
  });
});
