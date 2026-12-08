import type { MetaClient } from "@/modules/meta-gateway";

/**
 * Reads the campaigns and ad sets that can be used as sources. Read-only (GET only).
 *
 * Budget level: a campaign that has its own daily or lifetime budget uses a campaign budget
 * (Advantage campaign budget); otherwise each ad set has its own budget. Verified against
 * Ads Manager in Step 10.
 */

export type BudgetType = "daily" | "lifetime";

export type CampaignSummary = {
  id: string;
  name: string;
  objective: string;
  status: string;
  effectiveStatus: string;
  budgetLevel: "campaign" | "ad_set";
  /** The campaign's own budget, when the budget is at campaign level. */
  budgetType: BudgetType | null;
  budgetMinor: number | null;
};

export type AdSetSummary = {
  id: string;
  name: string;
  campaignId: string;
  status: string;
  effectiveStatus: string;
  /** The ad set's own budget, when the budget is at ad set level. */
  budgetType: BudgetType | null;
  budgetMinor: number | null;
  startTime: string | null;
  endTime: string | null;
};

/** Raised when a campaign or ad set doesn't belong to the expected account or campaign. */
export class SourceMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SourceMismatchError";
  }
}

type Raw = Record<string, unknown>;
type Page = { data?: Raw[]; paging?: { cursors?: { after?: string }; next?: string } };

const MAX_PAGES = 20;
const HIDDEN_STATUSES = new Set(["ARCHIVED", "DELETED"]);
const CAMPAIGN_FIELDS = "id,name,objective,status,effective_status,daily_budget,lifetime_budget,account_id";
const AD_SET_FIELDS =
  "id,name,campaign_id,account_id,status,effective_status,daily_budget,lifetime_budget,start_time,end_time";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const accountNumber = (id: string) => id.replace(/^act_/, "");

function budgetOf(raw: Raw): { budgetType: BudgetType | null; budgetMinor: number | null } {
  const daily = Number.parseInt(str(raw.daily_budget) || String(raw.daily_budget ?? ""), 10);
  const lifetime = Number.parseInt(str(raw.lifetime_budget) || String(raw.lifetime_budget ?? ""), 10);
  if (daily > 0) return { budgetType: "daily", budgetMinor: daily };
  if (lifetime > 0) return { budgetType: "lifetime", budgetMinor: lifetime };
  return { budgetType: null, budgetMinor: null };
}

function toCampaign(raw: Raw): CampaignSummary {
  const budget = budgetOf(raw);
  return {
    id: str(raw.id),
    name: str(raw.name) || str(raw.id),
    objective: str(raw.objective),
    status: str(raw.status),
    effectiveStatus: str(raw.effective_status),
    budgetLevel: budget.budgetType ? "campaign" : "ad_set",
    ...budget,
  };
}

function toAdSet(raw: Raw): AdSetSummary {
  return {
    id: str(raw.id),
    name: str(raw.name) || str(raw.id),
    campaignId: str(raw.campaign_id),
    status: str(raw.status),
    effectiveStatus: str(raw.effective_status),
    ...budgetOf(raw),
    startTime: str(raw.start_time) || null,
    endTime: str(raw.end_time) || null,
  };
}

async function fetchAll(client: Pick<MetaClient, "get">, path: string, fields: string): Promise<Raw[]> {
  const out: Raw[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const body = await client.get<Page>(path, { fields, limit: 100, after });
    out.push(...(body.data ?? []));
    after = body.paging?.cursors?.after;
    if (!body.paging?.next || !after) break;
  }
  return out;
}

const visible = (raw: Raw) => !HIDDEN_STATUSES.has(str(raw.effective_status));
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);

/** Campaigns in the account, excluding archived and deleted ones. */
export async function listCampaigns(client: Pick<MetaClient, "get">, accountId: string): Promise<CampaignSummary[]> {
  const raw = await fetchAll(client, `/${accountId}/campaigns`, CAMPAIGN_FIELDS);
  return raw.filter(visible).map(toCampaign).sort(byName);
}

/** One campaign, checked to belong to the account. */
export async function getCampaign(
  client: Pick<MetaClient, "get">,
  accountId: string,
  campaignId: string,
): Promise<CampaignSummary> {
  const raw = await client.get<Raw>(`/${campaignId}`, { fields: CAMPAIGN_FIELDS });
  if (str(raw.account_id) !== accountNumber(accountId)) {
    throw new SourceMismatchError("This campaign doesn't belong to the chosen ad account.");
  }
  return toCampaign(raw);
}

/** The campaign's ad sets, excluding archived and deleted ones. */
export async function listAdSets(client: Pick<MetaClient, "get">, campaignId: string): Promise<AdSetSummary[]> {
  const raw = await fetchAll(client, `/${campaignId}/adsets`, AD_SET_FIELDS);
  return raw.filter(visible).map(toAdSet).sort(byName);
}

/** One ad set, checked to belong to the account and the campaign. */
export async function getAdSet(
  client: Pick<MetaClient, "get">,
  accountId: string,
  campaignId: string,
  adSetId: string,
): Promise<AdSetSummary> {
  const raw = await client.get<Raw>(`/${adSetId}`, { fields: AD_SET_FIELDS });
  if (str(raw.account_id) !== accountNumber(accountId) || str(raw.campaign_id) !== campaignId) {
    throw new SourceMismatchError("This ad set doesn't belong to the chosen campaign.");
  }
  return toAdSet(raw);
}

export type CampaignModeCheck =
  | { ok: true; adSet: AdSetSummary }
  | { ok: false; reason: string };

/** Campaign mode needs exactly one ad set (archived and deleted ones don't count). */
export function checkCampaignMode(adSets: AdSetSummary[]): CampaignModeCheck {
  if (adSets.length === 1) return { ok: true, adSet: adSets[0] };
  if (adSets.length === 0) return { ok: false, reason: "This campaign has no ad sets, so there is nothing to copy." };
  return {
    ok: false,
    reason: `This campaign has ${adSets.length} ad sets. Campaign mode needs exactly one. Use ad set mode instead, or choose another campaign.`,
  };
}
