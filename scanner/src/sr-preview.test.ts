import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSrPreviewPayload,
  normalizeAriaSnapshotYaml,
  normalizeCdpAxTree,
  sampleCdpAxNodesForStorage,
  srPreviewFromStoredEvidence,
} from "./sr-preview.js";

describe("sr-preview normalize", () => {
  it("builds tree from CDP AX nodes and flags empty interactive names", () => {
    const raw = [
      {
        nodeId: "1",
        role: { type: "role", value: "RootWebArea" },
        name: { type: "computedString", value: "Demo" },
        childIds: ["2", "3"],
      },
      {
        nodeId: "2",
        role: { type: "role", value: "button" },
        name: { type: "computedString", value: "" },
        properties: [{ name: "focusable", value: { type: "booleanOrUndefined", value: true } }],
        childIds: [],
      },
      {
        nodeId: "3",
        role: { type: "role", value: "heading" },
        name: { type: "computedString", value: "Welcome" },
        properties: [{ name: "level", value: { type: "integer", value: 1 } }],
        childIds: [],
      },
    ];
    const { tree } = normalizeCdpAxTree(raw);
    const payload = buildSrPreviewPayload({
      url: "https://example.com/",
      source: "stored-evidence",
      tree,
    });
    assert.ok(payload.emptyNameCount >= 1);
    assert.ok(payload.flat.some((n) => n.role === "button" && n.emptyName));
    assert.ok(payload.outline.some((o) => o.kind === "heading" && o.name === "Welcome"));
    assert.ok(payload.announcements.some((a) => a.emptyName));
  });

  it("promotes children of ignored CDP bridge nodes (avoids RootWebArea-only trees)", () => {
    // Real Chromium pages often nest all content under an ignored structural child of RootWebArea.
    const raw = [
      {
        nodeId: "1",
        role: { type: "role", value: "RootWebArea" },
        name: { type: "computedString", value: "Shop" },
        childIds: ["2"],
      },
      {
        nodeId: "2",
        ignored: true,
        role: { type: "role", value: "generic" },
        name: { type: "computedString", value: "" },
        childIds: ["3", "4", "5"],
      },
      {
        nodeId: "3",
        role: { type: "role", value: "navigation" },
        name: { type: "computedString", value: "Primary" },
        childIds: ["6"],
      },
      {
        nodeId: "4",
        role: { type: "role", value: "heading" },
        name: { type: "computedString", value: "Deals" },
        properties: [{ name: "level", value: { type: "integer", value: 1 } }],
        childIds: [],
      },
      {
        nodeId: "5",
        role: { type: "role", value: "link" },
        name: { type: "computedString", value: "Buy now" },
        childIds: [],
      },
      {
        nodeId: "6",
        role: { type: "role", value: "link" },
        name: { type: "computedString", value: "Home" },
        childIds: [],
      },
    ];
    const { tree, truncated } = normalizeCdpAxTree(raw);
    assert.equal(truncated, false);
    const payload = buildSrPreviewPayload({
      url: "https://example.com/",
      source: "live-snapshot",
      tree,
    });
    assert.ok(payload.nodeCount > 1, `expected many nodes, got ${payload.nodeCount}`);
    assert.ok(payload.flat.some((n) => n.role === "RootWebArea"));
    assert.ok(payload.outline.some((o) => o.kind === "landmark" && o.role === "navigation"));
    assert.ok(payload.outline.some((o) => o.kind === "heading" && o.name === "Deals"));
    assert.ok(payload.flat.some((n) => n.role === "link" && n.name === "Buy now"));
    // Ignored bridge is promoted away — children sit directly under RootWebArea
    const root = payload.tree.find((n) => n.role === "RootWebArea");
    assert.ok(root?.children?.some((c) => c.role === "navigation"));
    assert.ok(root?.children?.some((c) => c.role === "heading"));
  });

  it("samples connected CDP nodes for storage including ignored bridges", () => {
    const raw = [
      { nodeId: "1", role: { value: "RootWebArea" }, name: { value: "A" }, childIds: ["2"] },
      { nodeId: "2", ignored: true, role: { value: "generic" }, childIds: ["3"] },
      { nodeId: "3", role: { value: "link" }, name: { value: "Go" }, childIds: [] },
      { nodeId: "orphan", role: { value: "button" }, name: { value: "X" }, childIds: [] },
    ];
    const sampled = sampleCdpAxNodesForStorage(raw, 10);
    assert.ok(sampled.some((n) => n.nodeId === "2"), "ignored bridge kept");
    assert.ok(sampled.some((n) => n.nodeId === "3"));
    // Orphan is also a root (not a child of anyone) — included when walking all roots
    assert.ok(sampled.some((n) => n.nodeId === "orphan"));
    const { tree } = normalizeCdpAxTree(sampled);
    const payload = buildSrPreviewPayload({
      url: "https://example.com/",
      source: "stored-evidence",
      tree,
    });
    assert.ok(payload.flat.some((n) => n.role === "link" && n.name === "Go"));
  });

  it("parses ariaSnapshot YAML into preview nodes", () => {
    const yaml = `
- banner:
  - link "Skip"
- main:
  - heading "Title" [level=1]
  - button
`;
    const { tree } = normalizeAriaSnapshotYaml(yaml);
    const payload = buildSrPreviewPayload({
      url: "https://example.com/",
      source: "live-snapshot",
      tree,
      ariaSnapshotYaml: yaml,
    });
    assert.ok(payload.outline.some((o) => o.kind === "landmark" && o.role === "banner"));
    assert.ok(payload.flat.some((n) => n.role === "button" && n.emptyName));
  });

  it("loads stored evidence JSON string", () => {
    const stored = JSON.stringify([
      {
        nodeId: "1",
        role: { value: "link" },
        name: { value: "Home" },
        childIds: [],
      },
    ]);
    const preview = srPreviewFromStoredEvidence(stored, { url: "https://example.com/" });
    assert.ok(preview);
    assert.equal(preview!.source, "stored-evidence");
    assert.ok(preview!.flat.some((n) => n.role === "link" && n.name === "Home"));
  });
});
