import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRateLimiter, hostnameFromUrl, resetRateLimitStores } from "./rate-limit.js";
import type { Request, Response } from "express";

function mockReq(ip = "1.2.3.4"): Request {
  return { ip, user: undefined } as unknown as Request;
}

function mockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown;
  const res = {
    setHeader(k: string, v: string) {
      headers[k] = v;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(b: unknown) {
      body = b;
      return this;
    },
  } as unknown as Response;
  return { res, headers, get statusCode() { return statusCode; }, get body() { return body; } };
}

describe("createRateLimiter", () => {
  it("allows up to limit then returns 429", () => {
    resetRateLimitStores();
    const limiter = createRateLimiter({ name: "test", limit: 2, windowMs: 60_000 });
    let nextCount = 0;
    const next = () => {
      nextCount += 1;
    };
    limiter(mockReq(), mockRes().res, next);
    limiter(mockReq(), mockRes().res, next);
    const blocked = mockRes();
    limiter(mockReq(), blocked.res, next);
    assert.equal(nextCount, 2);
    assert.equal(blocked.statusCode, 429);
  });
});

describe("hostnameFromUrl", () => {
  it("extracts hostname", () => {
    assert.equal(hostnameFromUrl("https://Example.COM/path"), "example.com");
  });
});
