import type { Browser, Page } from "playwright";
import { chromium } from "playwright";
import {
  flattenA11yTree,
  parseAriaSnapshotYaml,
  type A11yTreeNode,
} from "./checks/deep-audit-helpers.js";
import { dismissConsentBannerIfPresent } from "./consent-banner.js";
import { settleMainFrame } from "./navigation-settle.js";

/** Default cap for live / stored SR preview trees (virtualized UI can handle thousands). */
export const SR_PREVIEW_MAX_NODES = 2000;

const INTERACTIVE_ROLES = new Set([
  "button",
  "link",
  "textbox",
  "checkbox",
  "radio",
  "combobox",
  "listbox",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "treeitem",
]);

const LANDMARK_ROLES = new Set([
  "banner",
  "navigation",
  "main",
  "contentinfo",
  "complementary",
  "form",
  "search",
  "region",
  "aside",
  "footer",
  "header",
]);

const FOCUSABLE_ROLES = new Set([
  ...INTERACTIVE_ROLES,
  "heading",
  ...LANDMARK_ROLES,
  "img",
  "article",
  "dialog",
  "alertdialog",
  "tabpanel",
  "listitem",
  "cell",
  "gridcell",
  "row",
  "table",
  "list",
  "group",
  "toolbar",
  "menu",
  "menubar",
  "tree",
  "grid",
  "progressbar",
  "status",
  "alert",
  "log",
  "marquee",
  "timer",
]);

export interface SrPreviewNode {
  id: string;
  role: string;
  name: string;
  value?: string;
  description?: string;
  level?: number;
  depth: number;
  states: string[];
  /** Interactive role with empty accessible name (and not disabled). */
  emptyName: boolean;
  focusable: boolean;
  children?: SrPreviewNode[];
}

export interface SrPreviewOutlineItem {
  id: string;
  kind: "heading" | "landmark";
  role: string;
  name: string;
  level?: number;
  depth: number;
  emptyName: boolean;
}

export interface SrPreviewAnnouncement {
  id: string;
  index: number;
  role: string;
  name: string;
  value?: string;
  states: string[];
  /** Rough “what a SR might say” line for step-through / speech. */
  spoken: string;
  emptyName: boolean;
}

export interface SrPreviewResult {
  url: string;
  finalUrl: string;
  source: "stored-evidence" | "live-snapshot";
  capturedAt: string;
  nodeCount: number;
  emptyNameCount: number;
  /** Nested accessibility tree (preferred for UI). */
  tree: SrPreviewNode[];
  /** Flat walk order. */
  flat: SrPreviewNode[];
  outline: SrPreviewOutlineItem[];
  announcements: SrPreviewAnnouncement[];
  /** Optional raw YAML from Playwright ariaSnapshot when live-captured. */
  ariaSnapshotYaml?: string;
  truncated?: boolean;
  disclaimer: string;
}

export const SR_PREVIEW_DISCLAIMER =
  "Screen reader preview uses the browser accessibility tree (role / name / value / states). It is not a full NVDA, JAWS, or VoiceOver replacement — verify critical flows with a real screen reader in Chrome/Edge/Safari.";

type CdpAxValue = { type?: string; value?: unknown };
type CdpAxProperty = { name?: string; value?: CdpAxValue };
type CdpAxNode = {
  nodeId?: string;
  ignored?: boolean;
  role?: CdpAxValue;
  name?: CdpAxValue;
  description?: CdpAxValue;
  value?: CdpAxValue;
  properties?: CdpAxProperty[];
  childIds?: string[];
};

function axString(v: CdpAxValue | undefined): string {
  if (!v) return "";
  if (typeof v.value === "string") return v.value;
  if (v.value == null) return "";
  return String(v.value);
}

function propMap(props: CdpAxProperty[] | undefined): Map<string, unknown> {
  const m = new Map<string, unknown>();
  for (const p of props || []) {
    if (!p?.name) continue;
    m.set(p.name, p.value?.value);
  }
  return m;
}

function collectStates(props: Map<string, unknown>, extras?: Partial<A11yTreeNode>): string[] {
  const states: string[] = [];
  const push = (label: string, on: unknown) => {
    if (on === true || on === "true" || on === "mixed") states.push(on === "mixed" ? `${label}:mixed` : label);
  };
  push("disabled", props.get("disabled") ?? extras?.disabled);
  push("expanded", props.get("expanded") ?? extras?.expanded);
  push("focused", props.get("focused") ?? extras?.focused);
  const checked = props.get("checked") ?? extras?.checked;
  if (checked === true || checked === "true") states.push("checked");
  else if (checked === "mixed") states.push("checked:mixed");
  const pressed = props.get("pressed") ?? extras?.pressed;
  if (pressed === true || pressed === "true") states.push("pressed");
  else if (pressed === "mixed") states.push("pressed:mixed");
  push("selected", props.get("selected"));
  push("required", props.get("required"));
  push("readonly", props.get("readonly"));
  push("multiselectable", props.get("multiselectable"));
  push("modal", props.get("modal"));
  const invalid = props.get("invalid");
  if (invalid && invalid !== "false" && invalid !== false) {
    states.push(invalid === true || invalid === "true" ? "invalid" : `invalid:${String(invalid)}`);
  }
  const busy = props.get("busy");
  push("busy", busy);
  return states;
}

function isEmptyNameFlag(role: string, name: string, states: string[]): boolean {
  const r = role.toLowerCase();
  // CDP uses "image"; ARIA / Playwright often use "img"
  if (!INTERACTIVE_ROLES.has(r) && r !== "img" && r !== "image") return false;
  if (states.includes("disabled")) return false;
  return !name.trim();
}

function parseCdpAxNodes(raw: unknown): CdpAxNode[] {
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as CdpAxNode[]) : [];
    } catch {
      return [];
    }
  }
  if (Array.isArray(raw)) return raw as CdpAxNode[];
  if (raw && typeof raw === "object" && Array.isArray((raw as { nodes?: unknown }).nodes)) {
    return (raw as { nodes: CdpAxNode[] }).nodes;
  }
  return [];
}

/** Chromium-internal leaf roles that are not useful in an SR teaching tree. */
function isNoiseAxRole(role: string): boolean {
  const r = role.toLowerCase();
  return r === "inlinetextbox" || r === "none" || r === "presentation";
}

function isFocusableRole(role: string): boolean {
  const r = role.toLowerCase();
  if (!r || r === "none" || r === "presentation" || r === "generic" || r === "inlinetextbox") {
    return false;
  }
  return FOCUSABLE_ROLES.has(r) || INTERACTIVE_ROLES.has(r) || LANDMARK_ROLES.has(r);
}

function spokenLine(node: {
  role: string;
  name: string;
  value?: string;
  states: string[];
  level?: number;
}): string {
  const parts: string[] = [];
  const role = node.role || "unknown";
  if (role === "heading" && node.level) {
    parts.push(`heading level ${node.level}`);
  } else {
    parts.push(role);
  }
  if (node.name.trim()) parts.push(node.name.trim());
  else if (INTERACTIVE_ROLES.has(role.toLowerCase())) parts.push("(unnamed)");
  if (node.value != null && String(node.value).trim()) parts.push(String(node.value).trim());
  if (node.states.length) parts.push(node.states.join(", "));
  return parts.join(", ");
}

let idSeq = 0;
function nextId(prefix: string): string {
  idSeq += 1;
  return `${prefix}-${idSeq}`;
}

function resetIds(): void {
  idSeq = 0;
}

/**
 * Normalize Chrome DevTools Protocol Accessibility.getFullAXTree nodes
 * (same shape as scan evidence `accessibilityTreePreview`).
 *
 * Important: Chromium marks many structural AX nodes `ignored: true` while their
 * descendants are not. Skipping ignored nodes without promoting children collapses
 * real pages to a lone RootWebArea.
 */
export function normalizeCdpAxTree(
  raw: unknown,
  opts?: { maxNodes?: number }
): { tree: SrPreviewNode[]; truncated: boolean } {
  resetIds();
  const maxNodes = opts?.maxNodes ?? SR_PREVIEW_MAX_NODES;
  const nodes = parseCdpAxNodes(raw);

  const byId = new Map<string, CdpAxNode>();
  for (const n of nodes) {
    if (n?.nodeId) byId.set(n.nodeId, n);
  }

  const childOf = new Set<string>();
  for (const n of nodes) {
    for (const c of n.childIds || []) childOf.add(c);
  }
  const roots = nodes.filter((n) => n.nodeId && !childOf.has(n.nodeId));

  let count = 0;
  let truncated = false;

  /** Map a CDP node; ignored / noise roles promote their children at the same depth. */
  const walk = (n: CdpAxNode, depth: number): SrPreviewNode[] => {
    if (count >= maxNodes) {
      truncated = true;
      return [];
    }

    const role = axString(n.role) || "unknown";
    const promoteOnly = Boolean(n.ignored) || isNoiseAxRole(role);

    if (promoteOnly) {
      const promoted: SrPreviewNode[] = [];
      for (const cid of n.childIds || []) {
        if (count >= maxNodes) {
          truncated = true;
          break;
        }
        const child = byId.get(cid);
        if (!child) continue;
        promoted.push(...walk(child, depth));
      }
      return promoted;
    }

    const name = axString(n.name);
    const value = axString(n.value) || undefined;
    const description = axString(n.description) || undefined;
    const props = propMap(n.properties);
    const levelRaw = props.get("level");
    const level = typeof levelRaw === "number" ? levelRaw : Number(levelRaw) || undefined;
    const states = collectStates(props);
    const id = nextId("ax");
    count += 1;

    const children: SrPreviewNode[] = [];
    for (const cid of n.childIds || []) {
      if (count >= maxNodes) {
        truncated = true;
        break;
      }
      const child = byId.get(cid);
      if (!child) continue;
      children.push(...walk(child, depth + 1));
    }

    return [
      {
        id,
        role,
        name,
        value: value || undefined,
        description,
        level,
        depth,
        states,
        emptyName: isEmptyNameFlag(role, name, states),
        focusable: isFocusableRole(role),
        children: children.length ? children : undefined,
      },
    ];
  };

  const tree: SrPreviewNode[] = [];
  for (const r of roots) {
    tree.push(...walk(r, 0));
  }
  return { tree, truncated };
}

/**
 * Keep a connected CDP AX subset for scan evidence storage.
 * Includes ignored bridge nodes so `normalizeCdpAxTree` can rebuild children.
 * Caps by number of *kept* nodes (ignored bridges count toward the budget).
 */
export function sampleCdpAxNodesForStorage(raw: unknown, maxNodes = SR_PREVIEW_MAX_NODES): CdpAxNode[] {
  const nodes = parseCdpAxNodes(raw);
  if (!nodes.length || maxNodes <= 0) return [];

  const byId = new Map<string, CdpAxNode>();
  for (const n of nodes) {
    if (n?.nodeId) byId.set(n.nodeId, n);
  }
  const childOf = new Set<string>();
  for (const n of nodes) {
    for (const c of n.childIds || []) childOf.add(c);
  }
  const roots = nodes.filter((n) => n.nodeId && !childOf.has(n.nodeId));

  const kept: CdpAxNode[] = [];
  const seen = new Set<string>();

  const visit = (n: CdpAxNode): void => {
    if (!n.nodeId || seen.has(n.nodeId) || kept.length >= maxNodes) return;
    seen.add(n.nodeId);
    kept.push(n);
    for (const cid of n.childIds || []) {
      if (kept.length >= maxNodes) break;
      const child = byId.get(cid);
      if (child) visit(child);
    }
  };

  for (const r of roots) {
    if (kept.length >= maxNodes) break;
    visit(r);
  }
  return kept;
}

/** Convert Playwright ariaSnapshot YAML roots into SrPreviewNode trees. */
export function normalizeAriaSnapshotYaml(
  yaml: string,
  opts?: { maxNodes?: number }
): { tree: SrPreviewNode[]; truncated: boolean } {
  resetIds();
  const maxNodes = opts?.maxNodes ?? SR_PREVIEW_MAX_NODES;
  const roots = parseAriaSnapshotYaml(yaml);
  let count = 0;
  let truncated = false;

  const mapNode = (n: A11yTreeNode, depth: number): SrPreviewNode | null => {
    if (count >= maxNodes) {
      truncated = true;
      return null;
    }
    const role = (n.role || "unknown").toLowerCase();
    const name = n.name || "";
    const states = collectStates(new Map(), n);
    count += 1;
    const children: SrPreviewNode[] = [];
    for (const c of n.children || []) {
      const m = mapNode(c, depth + 1);
      if (m) children.push(m);
    }
    return {
      id: nextId("aria"),
      role,
      name,
      level: n.level,
      depth,
      states,
      emptyName: isEmptyNameFlag(role, name, states),
      focusable: isFocusableRole(role),
      children: children.length ? children : undefined,
    };
  };

  const tree: SrPreviewNode[] = [];
  for (const r of roots) {
    const m = mapNode(r, 0);
    if (m) tree.push(m);
  }
  return { tree, truncated };
}

function countSrNodes(nodes: SrPreviewNode[]): number {
  let n = 0;
  const walk = (list: SrPreviewNode[]) => {
    for (const node of list) {
      n += 1;
      if (node.children?.length) walk(node.children);
    }
  };
  walk(nodes);
  return n;
}

function mapPlaywrightAxNode(n: A11yTreeNode, depth: number): SrPreviewNode {
  const role = (n.role || "unknown").toLowerCase();
  const name = n.name || "";
  const states = collectStates(new Map(), n);
  const value =
    typeof (n as { value?: unknown }).value === "string"
      ? String((n as { value?: string }).value)
      : undefined;
  // Playwright historically used `children`; tolerate a singular `child` array slip.
  const rawChildren =
    n.children ||
    ((n as { child?: A11yTreeNode[] }).child as A11yTreeNode[] | undefined) ||
    [];
  return {
    id: nextId("pw"),
    role,
    name,
    value,
    level: n.level,
    depth,
    states,
    emptyName: isEmptyNameFlag(role, name, states),
    focusable: isFocusableRole(role),
    children: rawChildren.length
      ? rawChildren.map((c) => mapPlaywrightAxNode(c, depth + 1))
      : undefined,
  };
}

/**
 * Prefer Chrome CDP `Accessibility.getFullAXTree` (full child walk with ignored
 * promotion). Fall back to Playwright `ariaSnapshot` YAML, then legacy
 * `accessibility.snapshot({ interestingOnly: false })` when present.
 */
export async function snapshotPageA11y(page: Page): Promise<{
  tree: SrPreviewNode[];
  truncated: boolean;
  ariaSnapshotYaml?: string;
  method: "accessibility.snapshot" | "ariaSnapshot" | "cdp";
}> {
  const maxNodes = SR_PREVIEW_MAX_NODES;

  try {
    const client = await page.context().newCDPSession(page);
    try {
      await client.send("Accessibility.enable").catch(() => {});
      const tree = (await client.send("Accessibility.getFullAXTree", {})) as {
        nodes?: unknown[];
      };
      const normalized = normalizeCdpAxTree(tree.nodes ?? [], { maxNodes });
      // Prefer CDP when ignored-promote produced a real tree (not RootWebArea-only).
      if (countSrNodes(normalized.tree) > 1) {
        return { ...normalized, method: "cdp" };
      }
    } finally {
      await client.detach().catch(() => {});
    }
  } catch {
    /* fall through */
  }

  try {
    const yaml = String((await page.ariaSnapshot()) || "");
    if (yaml.trim()) {
      const normalized = normalizeAriaSnapshotYaml(yaml, { maxNodes });
      if (normalized.tree.length) {
        return { ...normalized, ariaSnapshotYaml: yaml, method: "ariaSnapshot" };
      }
    }
  } catch {
    /* fall through */
  }

  // Legacy / still present on some Playwright builds
  const ax = (page as Page & { accessibility?: { snapshot?: (o?: object) => Promise<unknown> } })
    .accessibility;
  if (ax && typeof ax.snapshot === "function") {
    try {
      const snap = (await ax.snapshot({ interestingOnly: false })) as A11yTreeNode | null;
      if (snap) {
        resetIds();
        const tree = [mapPlaywrightAxNode(snap, 0)];
        const flat = flattenA11yTree(snap, maxNodes);
        return {
          tree,
          truncated: flat.length >= maxNodes,
          method: "accessibility.snapshot",
        };
      }
    } catch {
      /* empty */
    }
  }

  // Last resort: CDP even if only RootWebArea
  try {
    const client = await page.context().newCDPSession(page);
    try {
      await client.send("Accessibility.enable").catch(() => {});
      const tree = (await client.send("Accessibility.getFullAXTree", {})) as {
        nodes?: unknown[];
      };
      return { ...normalizeCdpAxTree(tree.nodes ?? [], { maxNodes }), method: "cdp" };
    } finally {
      await client.detach().catch(() => {});
    }
  } catch {
    return { tree: [], truncated: false, method: "ariaSnapshot" };
  }
}

export function buildSrPreviewPayload(opts: {
  url: string;
  finalUrl?: string;
  source: SrPreviewResult["source"];
  tree: SrPreviewNode[];
  truncated?: boolean;
  ariaSnapshotYaml?: string;
  capturedAt?: string;
}): SrPreviewResult {
  const flat: SrPreviewNode[] = [];
  const walk = (nodes: SrPreviewNode[]) => {
    for (const n of nodes) {
      flat.push({ ...n, children: undefined });
      if (n.children?.length) walk(n.children);
    }
  };
  walk(opts.tree);

  const outline: SrPreviewOutlineItem[] = [];
  for (const n of flat) {
    const role = n.role.toLowerCase();
    if (role === "heading" || /^h[1-6]$/.test(role)) {
      outline.push({
        id: n.id,
        kind: "heading",
        role: "heading",
        name: n.name,
        level: n.level ?? ( /^h[1-6]$/.test(role) ? Number(role.slice(1)) : undefined),
        depth: n.depth,
        emptyName: !n.name.trim(),
      });
    } else if (LANDMARK_ROLES.has(role)) {
      outline.push({
        id: n.id,
        kind: "landmark",
        role,
        name: n.name,
        depth: n.depth,
        emptyName: false,
      });
    }
  }

  const announcements: SrPreviewAnnouncement[] = [];
  let idx = 0;
  for (const n of flat) {
    if (!n.focusable && !n.emptyName) continue;
    // Skip pure chrome roots that add noise
    if (n.role === "RootWebArea" || n.role === "WebArea" || n.role === "generic") continue;
    announcements.push({
      id: n.id,
      index: idx++,
      role: n.role,
      name: n.name,
      value: n.value,
      states: n.states,
      spoken: spokenLine(n),
      emptyName: n.emptyName,
    });
  }

  return {
    url: opts.url,
    finalUrl: opts.finalUrl || opts.url,
    source: opts.source,
    capturedAt: opts.capturedAt || new Date().toISOString(),
    nodeCount: flat.length,
    emptyNameCount: flat.filter((n) => n.emptyName).length,
    tree: opts.tree,
    flat,
    outline,
    announcements,
    ariaSnapshotYaml: opts.ariaSnapshotYaml,
    truncated: opts.truncated,
    disclaimer: SR_PREVIEW_DISCLAIMER,
  };
}

/** Build preview from stored scan report `accessibilityTreePreview` string/JSON. */
export function srPreviewFromStoredEvidence(
  accessibilityTreePreview: string | undefined | null,
  meta: { url: string; finalUrl?: string }
): SrPreviewResult | null {
  if (!accessibilityTreePreview || !String(accessibilityTreePreview).trim()) return null;
  const { tree, truncated } = normalizeCdpAxTree(accessibilityTreePreview);
  if (!tree.length) {
    // Maybe it was YAML
    const asYaml = normalizeAriaSnapshotYaml(String(accessibilityTreePreview));
    if (!asYaml.tree.length) return null;
    return buildSrPreviewPayload({
      url: meta.url,
      finalUrl: meta.finalUrl,
      source: "stored-evidence",
      tree: asYaml.tree,
      truncated: asYaml.truncated,
      ariaSnapshotYaml: String(accessibilityTreePreview).startsWith("-")
        ? String(accessibilityTreePreview)
        : undefined,
    });
  }
  return buildSrPreviewPayload({
    url: meta.url,
    finalUrl: meta.finalUrl,
    source: "stored-evidence",
    tree,
    truncated,
  });
}

export type CaptureSrPreviewOptions = {
  url: string;
  /** Injected browser; when omitted, launches/closes Chromium. */
  browser?: Browser;
  navigationTimeoutMs?: number;
  userAgent?: string;
};

/** Light one-page Playwright capture for SR preview (no full scan packs). */
export async function captureSrPreview(opts: CaptureSrPreviewOptions): Promise<SrPreviewResult> {
  const ownBrowser = !opts.browser;
  const browser =
    opts.browser ??
    (await chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    }));

  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    ...(opts.userAgent ? { userAgent: opts.userAgent } : {}),
  });
  const page = await context.newPage();
  const navTimeout = opts.navigationTimeoutMs ?? 45_000;
  try {
    await page.goto(opts.url, { waitUntil: "domcontentloaded", timeout: navTimeout });
    await settleMainFrame(page, { quietMs: 600, maxMs: 8_000, waitUntil: "domcontentloaded" });
    // Light consent dismiss so the main page AX tree is not buried under CMP chrome.
    await dismissConsentBannerIfPresent(page, () => {}).catch(() => false);
    await settleMainFrame(page, { quietMs: 400, maxMs: 5_000, waitUntil: "domcontentloaded" });
    // Short hydration settle for SPAs / late landmarks.
    await page.waitForTimeout(350).catch(() => {});
    const snap = await snapshotPageA11y(page);
    return buildSrPreviewPayload({
      url: opts.url,
      finalUrl: page.url(),
      source: "live-snapshot",
      tree: snap.tree,
      truncated: snap.truncated,
      ariaSnapshotYaml: snap.ariaSnapshotYaml,
    });
  } finally {
    await context.close().catch(() => {});
    if (ownBrowser) await browser.close().catch(() => {});
  }
}
