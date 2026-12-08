import type { MetaClient } from "@/modules/meta-gateway";

/**
 * Lists every ad account the signed-in person can reach, labelled with who owns it, with
 * accounts owned by the team's business portfolio (META_BUSINESS_ID) first. Read-only.
 *
 * Asks Meta three ways and merges the results:
 *  - personal:         /me/adaccounts (accounts the person can access)
 *  - portfolio_owned:  /<portfolio>/owned_ad_accounts
 *  - portfolio_client: /<portfolio>/client_ad_accounts (other businesses' accounts shared with the portfolio)
 * Which list includes which accounts is being verified against real data (R14).
 *
 * Seeing an account here never allows writing to it: writes are limited by META_WRITE_AD_ACCOUNT_IDS.
 */

export type AdAccountSummary = {
  /** act_<id> */
  id: string;
  name: string;
  currency: string;
  timezone: string;
  status: number;
  statusLabel: string;
  /** Only active accounts can be chosen. */
  selectable: boolean;
  /** portfolio: owned by META_BUSINESS_ID · other_business: owned by another business · no_business: personal */
  ownership: "portfolio" | "other_business" | "no_business";
  businessId: string | null;
  businessName: string | null;
  /** Which of Meta's lists returned this account. */
  sources: AccountSource[];
};

export type AccountSource = "personal" | "portfolio_owned" | "portfolio_client";

export type AccessibleAccounts = {
  /** Portfolio-owned accounts first, then the rest; each group sorted by name. */
  accounts: AdAccountSummary[];
  /** Lists Meta refused to return, with Meta's message (e.g. a missing permission). */
  failedSources: { source: AccountSource; message: string }[];
};

type RawAccount = {
  id?: string;
  name?: string;
  currency?: string;
  timezone_name?: string;
  account_status?: number;
  business?: { id?: string; name?: string };
};

type Page = { data?: RawAccount[]; paging?: { cursors?: { after?: string }; next?: string } };

// Meta's documented account_status values.
const STATUS_LABELS: Record<number, string> = {
  1: "Active",
  2: "Disabled",
  3: "Unsettled",
  7: "Pending risk review",
  8: "Pending settlement",
  9: "In grace period",
  100: "Pending closure",
  101: "Closed",
  201: "Any active",
  202: "Any closed",
};

const FIELDS = "id,name,currency,timezone_name,account_status,business{id,name}";
const MAX_PAGES = 20;

async function fetchAll(client: Pick<MetaClient, "get">, path: string): Promise<RawAccount[]> {
  const raw: RawAccount[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const body = await client.get<Page>(path, { fields: FIELDS, limit: 100, after });
    raw.push(...(body.data ?? []));
    after = body.paging?.cursors?.after;
    if (!body.paging?.next || !after) break;
  }
  return raw;
}

const normaliseId = (id: string) => (id.startsWith("act_") ? id : `act_${id}`);

export async function listAccessibleAdAccounts(
  client: Pick<MetaClient, "get">,
  portfolioBusinessId: string,
): Promise<AccessibleAccounts> {
  const lists: { source: AccountSource; path: string }[] = [
    { source: "personal", path: "/me/adaccounts" },
    { source: "portfolio_owned", path: `/${portfolioBusinessId}/owned_ad_accounts` },
    { source: "portfolio_client", path: `/${portfolioBusinessId}/client_ad_accounts` },
  ];

  const byId = new Map<string, { raw: RawAccount & { id: string }; sources: AccountSource[] }>();
  const failedSources: AccessibleAccounts["failedSources"] = [];

  for (const { source, path } of lists) {
    let raw: RawAccount[];
    try {
      raw = await fetchAll(client, path);
    } catch (e) {
      // The personal list is essential; the portfolio lists are extra and may need more permissions.
      if (source === "personal") throw e;
      failedSources.push({ source, message: (e as Error)?.message ?? String(e) });
      continue;
    }
    for (const a of raw) {
      if (typeof a.id !== "string") continue;
      const id = normaliseId(a.id);
      const entry = byId.get(id);
      if (entry) {
        if (!entry.sources.includes(source)) entry.sources.push(source);
        if (!entry.raw.business && a.business) entry.raw.business = a.business;
      } else {
        byId.set(id, { raw: { ...a, id }, sources: [source] });
      }
    }
  }

  const order = { portfolio: 0, other_business: 1, no_business: 2 } as const;
  const accounts: AdAccountSummary[] = [...byId.values()].map(({ raw: a, sources }) => {
    const status = a.account_status ?? 0;
    const businessId = a.business?.id ?? null;
    const ownership: AdAccountSummary["ownership"] = !businessId
      ? "no_business"
      : businessId === portfolioBusinessId
        ? "portfolio"
        : "other_business";
    return {
      id: a.id,
      name: a.name ?? a.id,
      currency: a.currency ?? "",
      timezone: a.timezone_name ?? "",
      status,
      statusLabel: STATUS_LABELS[status] ?? `Status ${status}`,
      selectable: status === 1,
      ownership,
      businessId,
      businessName: a.business?.name ?? null,
      sources,
    };
  });
  accounts.sort((x, y) => order[x.ownership] - order[y.ownership] || x.name.localeCompare(y.name));
  return { accounts, failedSources };
}

/**
 * One ad account, read as the signed-in person. Meta refuses the request if they can't access it,
 * so this doubles as an access check.
 */
export async function getAdAccount(
  client: Pick<MetaClient, "get">,
  accountId: string,
  portfolioBusinessId: string,
): Promise<AdAccountSummary> {
  const a = await client.get<RawAccount>(`/${accountId}`, { fields: FIELDS });
  const id = normaliseId(a.id ?? accountId);
  const status = a.account_status ?? 0;
  const businessId = a.business?.id ?? null;
  return {
    id,
    name: a.name ?? id,
    currency: a.currency ?? "",
    timezone: a.timezone_name ?? "",
    status,
    statusLabel: STATUS_LABELS[status] ?? `Status ${status}`,
    selectable: status === 1,
    ownership: !businessId ? "no_business" : businessId === portfolioBusinessId ? "portfolio" : "other_business",
    businessId,
    businessName: a.business?.name ?? null,
    sources: [],
  };
}
