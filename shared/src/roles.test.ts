import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { roleHasPermission } from "./roles.js";

describe("RBAC boundaries", () => {
  it("sales cannot manage Plesk servers or remediation", () => {
    assert.equal(roleHasPermission("SALES_REPRESENTATIVE", "plesk:server:manage"), false);
    assert.equal(roleHasPermission("SALES_REPRESENTATIVE", "remediation:manage"), false);
    assert.equal(roleHasPermission("SALES_REPRESENTATIVE", "monitoring:manage"), false);
    assert.equal(roleHasPermission("SALES_REPRESENTATIVE", "sales:prospect"), true);
  });

  it("dev team manages remediation/monitoring but not Plesk server config", () => {
    assert.equal(roleHasPermission("DEVELOPMENT_TEAM", "remediation:manage"), true);
    assert.equal(roleHasPermission("DEVELOPMENT_TEAM", "monitoring:manage"), true);
    assert.equal(roleHasPermission("DEVELOPMENT_TEAM", "plesk:server:manage"), false);
    assert.equal(roleHasPermission("DEVELOPMENT_TEAM", "plesk:inventory:manage"), true);
  });

  it("super admin has admin:system", () => {
    assert.equal(roleHasPermission("SUPER_ADMIN", "admin:system"), true);
    assert.equal(roleHasPermission("READ_ONLY_VIEWER", "admin:system"), false);
  });
});
