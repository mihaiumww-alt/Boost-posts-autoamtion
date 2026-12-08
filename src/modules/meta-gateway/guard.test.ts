import { describe, expect, it } from "vitest";
import { WriteBlockedError } from "./errors";
import { assertWriteAllowed, type WriteContext, type WritePolicy, type WriteRequest } from "./guard";

const policy: WritePolicy = { writesEnabled: true, allowedAdAccountIds: ["act_111"] };
const ctx: WriteContext = { adAccountId: "act_111", protectedIds: ["900", "901"] };

function ruleFor(request: WriteRequest, context = ctx, p = policy): string | null {
  try {
    assertWriteAllowed(request, context, p);
    return null;
  } catch (e) {
    if (e instanceof WriteBlockedError) return e.rule;
    throw e;
  }
}
const post = (path: string, params: Record<string, unknown>): WriteRequest => ({ method: "POST", path, params });

describe("write guard: allowed writes", () => {
  it("allows a paused ad set copy of a source", () => {
    expect(ruleFor(post("/900/copies", { status_option: "PAUSED", deep_copy: false }))).toBeNull();
  });
  it("allows creating a paused ad", () => {
    expect(ruleFor(post("/act_111/ads", { status: "PAUSED", creative: { creative_id: "5" } }))).toBeNull();
  });
  it("allows updating a created object's name and dates", () => {
    expect(ruleFor(post("/555", { name: "Black Friday|23.10.2026-1", end_time: "2026-12-31" }))).toBeNull();
  });
  it("allows the Advantage+ opt-out field (enroll_status OPT_OUT)", () => {
    const spec = { creative_features_spec: { standard_enhancements: { enroll_status: "OPT_OUT" } } };
    expect(ruleFor(post("/act_111/adcreatives", { degrees_of_freedom_spec: spec }))).toBeNull();
  });
  it("accepts the ad account with or without the act_ prefix", () => {
    expect(ruleFor(post("/555", { name: "x" }), { adAccountId: "111" })).toBeNull();
  });
});

describe("write guard: refused writes", () => {
  it("refuses everything while writes are disabled", () => {
    const off = { ...policy, writesEnabled: false };
    expect(ruleFor(post("/555", { name: "x" }), ctx, off)).toBe("writes-disabled");
  });
  it("refuses ad accounts that aren't on the allowlist", () => {
    expect(ruleFor(post("/555", { name: "x" }), { adAccountId: "act_222" })).toBe("account-not-allowed");
  });
  it("refuses a path for a different ad account than declared", () => {
    expect(ruleFor(post("/act_222/ads", { status: "PAUSED" }))).toBe("account-mismatch");
  });
  it.each([
    ["status ACTIVE", { status: "ACTIVE" }],
    ["lowercase active", { status: "active" }],
    ["status_option ACTIVE", { status_option: "ACTIVE" }],
    ["configured_status ACTIVE", { configured_status: "ACTIVE" }],
    ["ARCHIVED", { status: "ARCHIVED" }],
    ["nested object", { adset_spec: { status: "ACTIVE" } }],
    ["inside a JSON string", { adset_spec: JSON.stringify({ targeting: {}, status: "ACTIVE" }) }],
    ["inside an array", { ads: [{ status: "PAUSED" }, { status: "ACTIVE" }] }],
    ["INHERITED_FROM_SOURCE anywhere", { name: "x", note: "inherited_from_source" }],
  ])("refuses a non-paused status: %s", (_label, params) => {
    expect(ruleFor(post("/555", params as Record<string, unknown>))).toBe("forbidden-status");
  });
  it("refuses creating a campaign, ad set or ad without explicit PAUSED", () => {
    expect(ruleFor(post("/act_111/campaigns", { name: "x" }))).toBe("must-create-paused");
    expect(ruleFor(post("/act_111/adsets", { name: "x" }))).toBe("must-create-paused");
    expect(ruleFor(post("/act_111/ads", { name: "x" }))).toBe("must-create-paused");
  });
  it("refuses a copy without explicit status_option PAUSED", () => {
    expect(ruleFor(post("/900/copies", { deep_copy: false }))).toBe("must-copy-paused");
  });
  it("refuses changing a source object, but not copying it", () => {
    expect(ruleFor(post("/900", { name: "renamed" }))).toBe("protected-object");
    expect(ruleFor(post("/901", { daily_budget: 5000 }))).toBe("protected-object");
  });
  it("refuses every delete", () => {
    expect(ruleFor({ method: "DELETE", path: "/555", params: {} })).toBe("no-deletes");
  });
  it("refuses paths with a query string or odd characters", () => {
    expect(ruleFor(post("/555?status=ACTIVE", {}))).toBe("invalid-path");
    expect(ruleFor(post("/../555", {}))).toBe("invalid-path");
  });
});
