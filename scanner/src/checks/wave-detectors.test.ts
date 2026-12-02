import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BUILTIN_CHECKS } from "./builtin/index.js";
import { listRegisteredChecks } from "./registry.js";

/** Stable rule IDs introduced in the WAVE-class expansion (docs / inventory). */
export const WAVE_CLASS_NEW_RULE_IDS = [
  "custom-link-empty-name",
  "custom-button-empty-name",
  "custom-input-empty-name",
  "custom-area-empty-name",
  "custom-title-as-sole-name",
  "custom-svg-control-missing-name",
  "custom-duplicate-adjacent-names",
  "custom-link-suspicious-text",
  "custom-link-same-text-different-urls",
  "custom-link-redundant-adjacent",
  "custom-link-word-document",
  "custom-link-excel-document",
  "custom-link-powerpoint-document",
  "custom-link-office-document",
  "custom-skip-link-broken",
  "custom-same-page-link-broken",
  "custom-skip-link-not-keyboard-accessible",
  "custom-skip-link-target-not-focusable",
  "custom-heading-empty",
  "custom-heading-level-skip",
  "custom-main-missing",
  "custom-main-multiple",
  "custom-banner-missing",
  "custom-contentinfo-missing",
  "custom-h1-missing",
  "custom-heading-structure-missing",
  "custom-lang-invalid",
  "custom-html-role-presentation",
  "custom-label-empty",
  "custom-label-multiple",
  "custom-label-orphaned",
  "custom-radio-group-no-fieldset",
  "custom-checkbox-group-no-fieldset",
  "custom-select-missing-label",
  "custom-select-title-only",
  "custom-aria-reference-broken",
  "custom-aria-attribute-empty",
  "custom-aria-attribute-invalid",
  "custom-aria-hidden-on-focusable",
  "custom-aria-menu-no-items",
  "custom-input-image-alt-missing",
  "custom-linked-img-alt-missing",
  "custom-img-empty-alt-content-sized",
  "custom-img-alt-suspicious",
  "custom-img-alt-redundant",
  "custom-img-alt-duplicate-nearby",
  "custom-th-empty",
  "custom-table-layout-marked",
  "custom-table-likely-layout",
  "custom-table-complex-no-scope",
  "custom-list-possible",
  "custom-autofocus",
  "custom-accesskey-present",
  "custom-accesskey-collision",
  "custom-mouse-only-handler",
  "custom-applet-no-alternative",
  "custom-object-embed-no-alternative",
  "custom-audio-no-track",
  "custom-select-jump-menu",
] as const;

const WAVE_MODULE_IDS = [
  "accessible-names",
  "link-purpose",
  "skip-and-anchors",
  "structure-landmarks",
  "forms-extra",
  "aria-references",
  "images-extra",
  "tables-extra",
  "interaction-extras",
] as const;

describe("WAVE-class builtin modules", () => {
  it("registers all new check modules as enabled", () => {
    const ids = new Set(BUILTIN_CHECKS.map((m) => m.id));
    for (const id of WAVE_MODULE_IDS) {
      assert.ok(ids.has(id), `missing builtin module ${id}`);
      const mod = BUILTIN_CHECKS.find((m) => m.id === id)!;
      assert.notEqual(mod.enabled, false);
      assert.equal(typeof mod.run, "function");
    }
  });

  it("exposes new modules via listRegisteredChecks", () => {
    const ids = new Set(listRegisteredChecks().map((m) => m.id));
    for (const id of WAVE_MODULE_IDS) {
      assert.ok(ids.has(id), `not registered: ${id}`);
    }
  });

  it("documents a large new rule-id batch", () => {
    assert.ok(WAVE_CLASS_NEW_RULE_IDS.length >= 50, "expected dozens of new rule ids");
    const unique = new Set(WAVE_CLASS_NEW_RULE_IDS);
    assert.equal(unique.size, WAVE_CLASS_NEW_RULE_IDS.length);
  });
});
