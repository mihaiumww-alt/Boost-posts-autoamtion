import { describe, expect, it, vi } from "vitest";
import type { MetaClient } from "@/modules/meta-gateway";
import { listAccessibleAdAccounts } from "./accounts";

/** Simulated Meta responses: proves our merging and labelling, not which lists Meta really fills (R14). */

const BUSINESS = "4242";

/** responses: path -> list of pages, or an Error to throw. */
function client(responses: Record<string, unknown[] | Error>) {
  const queues = Object.fromEntries(
    Object.entries(responses).map(([k, v]) => [k, v instanceof Error ? v : [...v]]),
  ) as Record<string, unknown[] | Error>;
  const get = vi.fn(async (path: string) => {
    const q = queues[path];
    if (q instanceof Error) throw q;
    return q?.shift() ?? { data: [] };
  });
  const post = vi.fn(async () => {
    throw new Error("must not write");
  });
  return { get, post };
}

const list = (c: ReturnType<typeof client>) =>
  listAccessibleAdAccounts(c as unknown as Pick<MetaClient, "get">, BUSINESS);

const ME = "/me/adaccounts";
const OWNED = `/${BUSINESS}/owned_ad_accounts`;
const CLIENT = `/${BUSINESS}/client_ad_accounts`;

describe("listAccessibleAdAccounts", () => {
  it("merges the personal and portfolio lists without duplicates, portfolio-owned first", async () => {
    const c = client({
      [ME]: [
        {
          data: [
            { id: "act_2", name: "Zeta", currency: "RON", timezone_name: "Europe/Bucharest", account_status: 1, business: { id: BUSINESS, name: "Agency" } },
            { id: "act_4", name: "Personal", account_status: 1 },
          ],
        },
      ],
      [OWNED]: [{ data: [{ id: "act_2", name: "Zeta", account_status: 1, business: { id: BUSINESS } }, { id: "act_1", name: "Alpha", account_status: 1, business: { id: BUSINESS } }] }],
      [CLIENT]: [{ data: [{ id: "act_3", name: "Kaufland", account_status: 1, business: { id: "9999", name: "Kaufland Romania" } }] }],
    });
    const { accounts, failedSources } = await list(c);
    expect(failedSources).toEqual([]);
    expect(accounts.map((a) => [a.id, a.ownership, a.sources])).toEqual([
      ["act_1", "portfolio", ["portfolio_owned"]],
      ["act_2", "portfolio", ["personal", "portfolio_owned"]],
      ["act_3", "other_business", ["portfolio_client"]],
      ["act_4", "no_business", ["personal"]],
    ]);
    expect(accounts[1]).toMatchObject({ currency: "RON", businessName: "Agency" });
    expect(accounts[2]).toMatchObject({ businessName: "Kaufland Romania" });
  });

  it("reports a portfolio list Meta refuses, and still returns the others", async () => {
    const c = client({
      [ME]: [{ data: [{ id: "act_1", name: "A", account_status: 1, business: { id: BUSINESS } }] }],
      [OWNED]: [{ data: [] }],
      [CLIENT]: new Error("(#200) Requires business_management permission"),
    });
    const { accounts, failedSources } = await list(c);
    expect(accounts).toHaveLength(1);
    expect(failedSources).toEqual([{ source: "portfolio_client", message: "(#200) Requires business_management permission" }]);
  });

  it("fails if the personal list itself fails", async () => {
    const c = client({ [ME]: new Error("Session expired") });
    await expect(list(c)).rejects.toThrow("Session expired");
  });

  it("follows pagination", async () => {
    const c = client({
      [ME]: [
        { data: [{ id: "act_1", name: "A", account_status: 1 }], paging: { cursors: { after: "c1" }, next: "https://next" } },
        { data: [{ id: "act_2", name: "B", account_status: 1 }], paging: { cursors: { after: "c2" } } },
      ],
    });
    const { accounts } = await list(c);
    expect(accounts).toHaveLength(2);
    expect(c.get).toHaveBeenCalledWith(ME, expect.objectContaining({ after: "c1" }));
  });

  it("marks only active accounts as selectable", async () => {
    const c = client({
      [ME]: [
        {
          data: [
            { id: "act_1", name: "Live", account_status: 1, business: { id: BUSINESS } },
            { id: "act_2", name: "Off", account_status: 2, business: { id: BUSINESS } },
            { id: "act_3", name: "Gone", account_status: 101, business: { id: BUSINESS } },
          ],
        },
      ],
    });
    const { accounts } = await list(c);
    expect(accounts.map((a) => [a.name, a.selectable, a.statusLabel])).toEqual([
      ["Gone", false, "Closed"],
      ["Live", true, "Active"],
      ["Off", false, "Disabled"],
    ]);
  });

  it("only reads, never writes", async () => {
    const c = client({});
    await list(c);
    expect(c.post).not.toHaveBeenCalled();
  });
});
