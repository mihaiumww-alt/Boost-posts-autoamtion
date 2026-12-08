import { describe, expect, it, vi } from "vitest";
import { completeLogin, type LoginDeps } from "./login";

function deps(overrides: Partial<LoginDeps> = {}) {
  const d: LoginDeps = {
    exchangeCode: vi.fn(async () => ({ accessToken: "short" })),
    exchangeLongLived: vi.fn(async () => ({ accessToken: "long" })),
    inspectToken: vi.fn(async () => ({
      isValid: true,
      userId: "111",
      scopes: ["ads_read", "ads_management"],
      expiresAt: new Date("2027-02-01T00:00:00Z"),
    })),
    fetchMe: vi.fn(async () => ({ id: "111", name: "Mihai" })),
    saveUserAndToken: vi.fn(async () => ({ userId: "user-1" })),
    ...overrides,
  };
  return d;
}

const ok = { code: "c", state: "s", expectedState: "s" };

describe("completeLogin", () => {
  it("signs in an allowlisted person and stores the long-lived token", async () => {
    const d = deps();
    await expect(completeLogin(ok, ["111"], d)).resolves.toEqual({
      kind: "signed_in",
      userId: "user-1",
      longLivedExchange: "ok",
    });
    expect(d.saveUserAndToken).toHaveBeenCalledWith({
      metaUserId: "111",
      name: "Mihai",
      accessToken: "long",
      scopes: ["ads_read", "ads_management"],
      expiresAt: new Date("2027-02-01T00:00:00Z"),
    });
  });

  it("turns away someone not on the allowlist and stores nothing", async () => {
    const d = deps();
    await expect(completeLogin(ok, ["999"], d)).resolves.toEqual({
      kind: "not_allowed",
      metaUserId: "111",
      name: "Mihai",
    });
    expect(d.saveUserAndToken).not.toHaveBeenCalled();
  });

  it("refuses a callback whose state doesn't match, before contacting Meta", async () => {
    const d = deps();
    await expect(completeLogin({ ...ok, expectedState: "other" }, ["111"], d)).resolves.toEqual({
      kind: "error",
      reason: "state_mismatch",
    });
    await expect(completeLogin({ ...ok, expectedState: undefined }, ["111"], d)).resolves.toMatchObject({
      reason: "state_mismatch",
    });
    expect(d.exchangeCode).not.toHaveBeenCalled();
  });

  it("reports a cancelled login", async () => {
    const d = deps();
    await expect(completeLogin({ error: "access_denied" }, ["111"], d)).resolves.toEqual({
      kind: "error",
      reason: "cancelled",
    });
    expect(d.exchangeCode).not.toHaveBeenCalled();
  });

  it("keeps the first token when the long-lived exchange fails", async () => {
    const d = deps({ exchangeLongLived: vi.fn(async () => Promise.reject(new Error("not supported"))) });
    await expect(completeLogin(ok, ["111"], d)).resolves.toMatchObject({ longLivedExchange: "failed" });
    expect(d.saveUserAndToken).toHaveBeenCalledWith(expect.objectContaining({ accessToken: "short" }));
  });

  it("rejects an invalid token", async () => {
    const d = deps({
      inspectToken: vi.fn(async () => ({ isValid: false, userId: null, scopes: [], expiresAt: null })),
    });
    await expect(completeLogin(ok, ["111"], d)).resolves.toEqual({ kind: "error", reason: "token_invalid" });
    expect(d.saveUserAndToken).not.toHaveBeenCalled();
  });

  it("rejects a token that belongs to someone else", async () => {
    const d = deps({ fetchMe: vi.fn(async () => ({ id: "222", name: "Other" })) });
    await expect(completeLogin(ok, ["111", "222"], d)).resolves.toEqual({ kind: "error", reason: "user_mismatch" });
    expect(d.saveUserAndToken).not.toHaveBeenCalled();
  });
});
