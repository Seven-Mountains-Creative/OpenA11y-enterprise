import { MockPleskClient } from "./mock-client.js";
import { RestPleskClient } from "./rest-client.js";
import type { PleskClient, PleskClientConfig } from "./types.js";

/**
 * Build a read-only Plesk client.
 * Prefer `useMock: true` in development when no live server is available.
 */
export function createPleskClient(cfg: PleskClientConfig): PleskClient {
  if (cfg.useMock || process.env.PLESK_FORCE_MOCK === "1") {
    return new MockPleskClient(cfg);
  }
  return new RestPleskClient(cfg);
}
