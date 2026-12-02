import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canCancelScanJob,
  inFlightScanLabel,
  isInFlightScanStatus,
} from "./monitoring.js";

describe("monitoring scan job helpers", () => {
  it("treats QUEUED and ACTIVE as in-flight", () => {
    assert.equal(isInFlightScanStatus("QUEUED"), true);
    assert.equal(isInFlightScanStatus("ACTIVE"), true);
    assert.equal(isInFlightScanStatus("COMPLETED"), false);
    assert.equal(isInFlightScanStatus("FAILED"), false);
    assert.equal(isInFlightScanStatus("CANCELLED"), false);
  });

  it("allows cancel only for QUEUED", () => {
    assert.equal(canCancelScanJob("QUEUED"), true);
    assert.equal(canCancelScanJob("ACTIVE"), false);
    assert.equal(canCancelScanJob("COMPLETED"), false);
    assert.equal(canCancelScanJob("CANCELLED"), false);
  });

  it("labels in-flight states for the Attention UI", () => {
    assert.equal(inFlightScanLabel("QUEUED"), "Queued");
    assert.equal(inFlightScanLabel("ACTIVE"), "Scanning…");
  });
});
