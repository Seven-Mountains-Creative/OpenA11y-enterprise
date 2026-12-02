import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  findMonorepoRoot,
  legacyLocalReportStorageRoots,
  resolveLocalReportStorageRoot,
} from "./paths.js";

describe("report storage paths", () => {
  it("finds monorepo root from package cwd", () => {
    const root = findMonorepoRoot(path.join(process.cwd(), "reporting"));
    assert.ok(root);
    assert.match(root.replace(/\\/g, "/"), /ada-widget$/);
  });

  it("resolves relative REPORT_STORAGE_DIR from monorepo root", () => {
    const root = findMonorepoRoot();
    const resolved = resolveLocalReportStorageRoot(".data/reports");
    assert.equal(resolved, path.resolve(root, ".data", "reports"));
  });

  it("keeps absolute REPORT_STORAGE_DIR", () => {
    const abs = path.resolve("/tmp/opena11y-reports");
    assert.equal(resolveLocalReportStorageRoot(abs), abs);
  });

  it("lists legacy package-relative roots", () => {
    const root = findMonorepoRoot();
    const legacy = legacyLocalReportStorageRoots(root);
    assert.ok(legacy.some((p) => p.includes(`${path.sep}worker${path.sep}`)));
    assert.ok(legacy.some((p) => p.includes(`${path.sep}api${path.sep}`)));
  });
});
