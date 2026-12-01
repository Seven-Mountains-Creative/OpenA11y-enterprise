import type { PleskClient, PleskClientConfig, PleskDomainRecord, PleskHealth } from "./types.js";

/**
 * DEV/TEST ONLY — clearly labeled synthetic inventory.
 * Never report this as a connected production Plesk server in UI status without `mode: mock`.
 */
export class MockPleskClient implements PleskClient {
  readonly mode = "mock" as const;

  constructor(private readonly cfg: PleskClientConfig) {}

  async health(): Promise<PleskHealth> {
    return {
      ok: true,
      mode: "mock",
      message: "MOCK Plesk adapter — not a live server connection",
      apiVersionHint: "mock-1.0 (not real Plesk REST)",
    };
  }

  async listDomains(): Promise<PleskDomainRecord[]> {
    const seed: PleskDomainRecord[] = [
      {
        externalId: "mock-1",
        name: "example-mock.test",
        primaryDomain: "example-mock.test",
        isAlias: false,
        subscriptionId: "sub-100",
        subscriptionName: "Mock Subscription A",
        hostingStatus: "ACTIVE",
        ownerLogin: "mock-owner",
        hasWordpress: true,
      },
      {
        externalId: "mock-2",
        name: "www.example-mock.test",
        primaryDomain: "example-mock.test",
        isAlias: true,
        aliasOf: "example-mock.test",
        subscriptionId: "sub-100",
        subscriptionName: "Mock Subscription A",
        hostingStatus: "ACTIVE",
        ownerLogin: "mock-owner",
        hasWordpress: null,
      },
      {
        externalId: "mock-3",
        name: "shop-demo.test",
        primaryDomain: "shop-demo.test",
        isAlias: false,
        subscriptionId: "sub-200",
        subscriptionName: "Mock Subscription B",
        hostingStatus: "SUSPENDED",
        ownerLogin: "mock-shop",
        hasWordpress: false,
      },
      {
        externalId: "mock-4",
        name: "docs.shop-demo.test",
        primaryDomain: "shop-demo.test",
        isAlias: false,
        subscriptionId: "sub-200",
        subscriptionName: "Mock Subscription B",
        hostingStatus: "ACTIVE",
        ownerLogin: "mock-shop",
        hasWordpress: null,
      },
    ];

    return filterDomains(seed, this.cfg.includeDomains, this.cfg.excludeDomains);
  }
}

export function filterDomains(
  domains: PleskDomainRecord[],
  include?: string[],
  exclude?: string[]
): PleskDomainRecord[] {
  const inc = (include ?? []).map((d) => d.toLowerCase());
  const exc = (exclude ?? []).map((d) => d.toLowerCase());
  return domains.filter((d) => {
    const n = d.name.toLowerCase();
    if (exc.some((e) => n === e || n.endsWith(`.${e}`))) return false;
    if (inc.length && !inc.some((i) => n === i || n.endsWith(`.${i}`))) return false;
    return true;
  });
}
