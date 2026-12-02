/** Client types for GET /api/v1/scans/:id/sr-preview and POST /api/v1/sr-preview */

export interface SrPreviewNode {
  id: string;
  role: string;
  name: string;
  value?: string;
  description?: string;
  level?: number;
  depth: number;
  states: string[];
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
  tree: SrPreviewNode[];
  flat: SrPreviewNode[];
  outline: SrPreviewOutlineItem[];
  announcements: SrPreviewAnnouncement[];
  ariaSnapshotYaml?: string;
  truncated?: boolean;
  disclaimer: string;
}

export interface SrReadAllItem {
  id: string;
  spoken: string;
}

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

const NOISE_ROLES = new Set([
  "rootwebarea",
  "webarea",
  "inlinetextbox",
  "none",
  "presentation",
  "ignored",
]);

const STRUCTURAL_EMPTY_SKIP = new Set(["generic", "group"]);

function spokenLineForNode(node: {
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

/** Whether a flat AX node is worth speaking during Read all. */
export function isReadableForReadAll(node: SrPreviewNode): boolean {
  const role = (node.role || "").toLowerCase();
  if (!role || NOISE_ROLES.has(role)) return false;

  const name = node.name.trim();
  const value = (node.value ?? "").trim();
  const hasText = Boolean(name || value);

  // Empty generics / anonymous groups are pure tree noise.
  if ((role === "generic" || role === "group") && !hasText && !node.emptyName) return false;

  // Static / text leaves only when they carry content.
  if (
    (role === "statictext" || role === "text" || role === "labeltext" || role === "paragraph") &&
    !hasText
  ) {
    return false;
  }

  // Prefer meaningful announcements.
  if (role === "heading" || /^h[1-6]$/.test(role)) return true;
  if (LANDMARK_ROLES.has(role)) return hasText || role === "main" || role === "navigation" || role === "banner" || role === "contentinfo";
  if (INTERACTIVE_ROLES.has(role) || node.emptyName) return true;
  if (role === "img" || role === "image") return true;
  if (role === "statictext" || role === "text" || role === "labeltext" || role === "paragraph") return true;
  if (hasText) return true;
  if (node.focusable) return true;

  // Skip remaining empty structural wrappers.
  if (STRUCTURAL_EMPTY_SKIP.has(role) || !hasText) return false;
  return true;
}

/** Flattened AX-order utterances for continuous Read all. */
export function buildReadAllQueue(flat: SrPreviewNode[]): SrReadAllItem[] {
  const items: SrReadAllItem[] = [];
  for (const n of flat) {
    if (!isReadableForReadAll(n)) continue;
    const spoken = spokenLineForNode(n);
    if (!spoken.trim()) continue;
    items.push({ id: n.id, spoken });
  }
  return items;
}

export function speakText(text: string): SpeechSynthesisUtterance | null {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1;
  window.speechSynthesis.speak(u);
  return u;
}

export function stopSpeaking(): void {
  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}

export type SpeakReadAllOptions = {
  onUtteranceStart?: (item: SrReadAllItem, index: number) => void;
  onComplete?: () => void;
};

export type SpeakReadAllHandle = {
  stop: () => void;
};

/**
 * Queue Web Speech utterances in order. Approximation of continuous SR reading —
 * not NVDA/VoiceOver fidelity.
 */
export function speakReadAll(items: SrReadAllItem[], opts: SpeakReadAllOptions = {}): SpeakReadAllHandle {
  let cancelled = false;
  let completed = false;
  let index = 0;
  let resumeTimer: ReturnType<typeof setInterval> | null = null;

  const clearResume = () => {
    if (resumeTimer != null) {
      clearInterval(resumeTimer);
      resumeTimer = null;
    }
  };

  const finish = () => {
    if (completed) return;
    completed = true;
    clearResume();
    opts.onComplete?.();
  };

  const stop = () => {
    cancelled = true;
    stopSpeaking();
    finish();
  };

  if (typeof window === "undefined" || !window.speechSynthesis || items.length === 0) {
    queueMicrotask(() => finish());
    return {
      stop: () => {
        cancelled = true;
        finish();
      },
    };
  }

  window.speechSynthesis.cancel();

  // Chrome may pause long continuous speech; nudge resume while active.
  resumeTimer = setInterval(() => {
    if (cancelled) return;
    try {
      if (window.speechSynthesis.speaking && window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    } catch {
      /* ignore */
    }
  }, 8000);

  const speakNext = () => {
    if (cancelled) return;
    if (index >= items.length) {
      finish();
      return;
    }
    const item = items[index];
    opts.onUtteranceStart?.(item, index);
    const u = new SpeechSynthesisUtterance(item.spoken);
    u.rate = 1;
    u.onend = () => {
      if (cancelled) return;
      index += 1;
      speakNext();
    };
    u.onerror = (ev: SpeechSynthesisErrorEvent) => {
      if (cancelled) return;
      // interrupted / canceled ends the queue; other errors skip ahead
      if (ev.error === "interrupted" || ev.error === "canceled") {
        finish();
        return;
      }
      index += 1;
      speakNext();
    };
    window.speechSynthesis.speak(u);
  };

  // Brief delay so cancel() settles before the first utterance (Chrome quirk).
  window.setTimeout(() => {
    if (!cancelled) speakNext();
  }, 40);

  return { stop };
}
