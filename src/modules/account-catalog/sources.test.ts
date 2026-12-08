import { describe, expect, it, vi } from "vitest";
import type { MetaClient } from "@/modules/meta-gateway";
import {
  checkCampaignMode,
  getAdSet,
  getCampaign,
  listAdSets,
  listCampaigns,
  SourceMismatchError,
  type AdSetSummary,
} from "./sources";

/** Simulated Meta responses: proves our reading of the fields, not that Meta fills them this way. */

function client(responses: Record<string, unknown[]>) {
  const queues = Object.fromEntries(Object.entries(responses).map(([k, v]) => [k, [...v]]));
  const get = vi.fn(async (path: string) => queues[path]?.shift() ?? { data: [] });
  const post = vi.fn(async () => {
    throw new Error("must not write");
  });
  return { get, post, asClient: { get } as unknown as Pick<MetaClient, "get"> };
}

describe("campaigns", () => {
  it("detects campaign-level and ad-set-level budgets, and hides archived and deleted campaigns", async () => {
    const c = client({
      "/act_1/campaigns": [
        {
          data: [
            { id: "10", name: "B campaign budget", objective: "OUTCOME_TRAFFIC", status: "PAUSED", effective_status: "PAUSED", daily_budget: "5000", account_id: "1" },
            { id: "11", name: "A ad set budget", objective: "OUTCOME_TRAFFIC", status: "PAUSED", effective_status: "PAUSED", account_id: "1" },
            { id: "12", name: "C lifetime", status: "ACTIVE", effective_status: "ACTIVE", lifetime_budget: "100000", daily_budget: "0", account_id: "1" },
            { id: "13", name: "Old", status: "ARCHIVED", effective_status: "ARCHIVED", account_id: "1" },
            { id: "14", name: "Gone", status: "DELETED", effective_status: "DELETED", account_id: "1" },
          ],
        },
      ],
    });
    const campaigns = await listCampaigns(c.asClient, "act_1");
    expect(campaigns.map((x) => [x.id, x.budgetLevel, x.budgetType, x.budgetMinor])).toEqual([
      ["11", "ad_set", null, null],
      ["10", "campaign", "daily", 5000],
      ["12", "campaign", "lifetime", 100000],
    ]);
    expect(c.post).not.toHaveBeenCalled();
  });

  it("refuses a campaign from another ad account", async () => {
    const c = client({ "/10": [{ id: "10", name: "X", account_id: "999" }] });
    await expect(getCampaign(c.asClient, "act_1", "10")).rejects.toBeInstanceOf(SourceMismatchError);
  });

  it("accepts a campaign from the chosen ad account", async () => {
    const c = client({ "/10": [{ id: "10", name: "X", account_id: "1", daily_budget: "2500" }] });
    await expect(getCampaign(c.asClient, "act_1", "10")).resolves.toMatchObject({ budgetLevel: "campaign", budgetMinor: 2500 });
  });
});

describe("ad sets", () => {
  it("lists ad sets with their own budget and schedule, hiding archived ones", async () => {
    const c = client({
      "/10/adsets": [
        {
          data: [
            { id: "20", name: "Set B", campaign_id: "10", account_id: "1", effective_status: "PAUSED", daily_budget: "1000", start_time: "2027-01-01T10:00:00+0100" },
            { id: "21", name: "Set A", campaign_id: "10", account_id: "1", effective_status: "PAUSED", lifetime_budget: "30000", end_time: "2027-02-01T10:00:00+0100" },
            { id: "22", name: "Set old", campaign_id: "10", account_id: "1", effective_status: "ARCHIVED" },
          ],
          paging: { cursors: { after: "x" }, next: "https://next" },
        },
        { data: [{ id: "23", name: "Set C", campaign_id: "10", account_id: "1", effective_status: "ACTIVE" }] },
      ],
    });
    const sets = await listAdSets(c.asClient, "10");
    expect(sets.map((s) => [s.id, s.budgetType, s.budgetMinor, s.startTime, s.endTime])).toEqual([
      ["21", "lifetime", 30000, null, "2027-02-01T10:00:00+0100"],
      ["20", "daily", 1000, "2027-01-01T10:00:00+0100", null],
      ["23", null, null, null, null],
    ]);
    expect(c.get).toHaveBeenCalledTimes(2);
  });

  it("refuses an ad set from another campaign or account", async () => {
    const wrongCampaign = client({ "/20": [{ id: "20", campaign_id: "99", account_id: "1" }] });
    await expect(getAdSet(wrongCampaign.asClient, "act_1", "10", "20")).rejects.toBeInstanceOf(SourceMismatchError);
    const wrongAccount = client({ "/20": [{ id: "20", campaign_id: "10", account_id: "2" }] });
    await expect(getAdSet(wrongAccount.asClient, "act_1", "10", "20")).rejects.toBeInstanceOf(SourceMismatchError);
  });
});

describe("campaign mode", () => {
  const set = (id: string): AdSetSummary => ({
    id,
    name: id,
    campaignId: "10",
    status: "PAUSED",
    effectiveStatus: "PAUSED",
    budgetType: null,
    budgetMinor: null,
    startTime: null,
    endTime: null,
  });
  it("needs exactly one ad set", () => {
    expect(checkCampaignMode([set("a")])).toEqual({ ok: true, adSet: set("a") });
    expect(checkCampaignMode([])).toMatchObject({ ok: false });
    const two = checkCampaignMode([set("a"), set("b")]);
    expect(two).toMatchObject({ ok: false });
    if (!two.ok) expect(two.reason).toContain("2 ad sets");
  });
});
