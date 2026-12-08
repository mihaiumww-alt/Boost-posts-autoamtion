import { describe, expect, it, vi } from "vitest";
import { createMetaClient, type MetaClientOptions } from "./client";
import { MetaApiError, MetaNetworkError, WriteBlockedError } from "./errors";

/**
 * All tests use a simulated fetch. They prove how OUR code behaves, not how Meta behaves.
 */

const TOKEN = "EAATESTTOKEN1234567890abcdefghij";
const SECRET = "test-app-secret-0123456789abcdef";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function setup(responses: (Response | Error)[], overrides: Partial<MetaClientOptions> = {}) {
  const queue = [...responses];
  const fetchMock = vi.fn<typeof fetch>(async () => {
    const next = queue.shift();
    if (!next) throw new Error("unexpected extra request");
    if (next instanceof Error) throw next;
    return next;
  });
  const sleeps: number[] = [];
  const client = createMetaClient({
    apiVersion: "v26.0",
    accessToken: TOKEN,
    appSecret: SECRET,
    writePolicy: { writesEnabled: true, allowedAdAccountIds: ["act_111"] },
    fetch: fetchMock,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    minIntervalMs: 0,
    ...overrides,
  });
  const url = (i = 0) => new URL(String(fetchMock.mock.calls[i][0]));
  const init = (i = 0) => fetchMock.mock.calls[i][1] as RequestInit;
  const body = (i = 0) => init(i).body as URLSearchParams;
  return { client, fetchMock, sleeps, url, init, body };
}

describe("reads", () => {
  it("calls the pinned API version with the token and appsecret_proof", async () => {
    const { client, url: calledUrl } = setup([jsonResponse(200, { id: "1", name: "Me" })]);
    await expect(client.get("/me", { fields: "id,name" })).resolves.toEqual({ id: "1", name: "Me" });
    const url = calledUrl();
    expect(url.origin + url.pathname).toBe("https://graph.facebook.com/v26.0/me");
    expect(url.searchParams.get("fields")).toBe("id,name");
    expect(url.searchParams.get("access_token")).toBe(TOKEN);
    expect(url.searchParams.get("appsecret_proof")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("retries a read after throttling, with backoff", async () => {
    const { client, fetchMock, sleeps } = setup([
      jsonResponse(400, { error: { message: "User request limit reached", code: 17 } }),
      jsonResponse(200, { ok: true }),
    ]);
    await expect(client.get("/me")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleeps).toEqual([1000]);
  });

  it("gives up after the retry limit and reports the throttling error", async () => {
    const throttled = () => jsonResponse(400, { error: { message: "limit", code: 80004 } });
    const { client, fetchMock } = setup([throttled(), throttled(), throttled()], { maxRetries: 2 });
    const error = await client.get("/me").catch((e) => e);
    expect(error).toBeInstanceOf(MetaApiError);
    expect((error as MetaApiError).isRateLimit).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("refuses an invalid path without sending anything", async () => {
    const { client, fetchMock } = setup([]);
    await expect(client.get("/me?fields=id")).rejects.toThrow("Invalid Meta API path");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("writes", () => {
  it.each([
    ["status ACTIVE", "/555", { status: "ACTIVE" }, { adAccountId: "act_111" }],
    ["copy without PAUSED", "/900/copies", { deep_copy: false }, { adAccountId: "act_111" }],
    ["INHERITED_FROM_SOURCE", "/900/copies", { status_option: "INHERITED_FROM_SOURCE" }, { adAccountId: "act_111" }],
    ["account not allowed", "/555", { name: "x" }, { adAccountId: "act_999" }],
    ["source object changed", "/900", { name: "x" }, { adAccountId: "act_111", protectedIds: ["900"] }],
    ["ad without status", "/act_111/ads", { name: "x" }, { adAccountId: "act_111" }],
  ])("sends nothing when the guard refuses: %s", async (_label, path, params, context) => {
    const { client, fetchMock } = setup([jsonResponse(200, { id: "x" })]);
    await expect(client.post(path, params, context)).rejects.toBeInstanceOf(WriteBlockedError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends nothing while writes are disabled", async () => {
    const { client, fetchMock } = setup([jsonResponse(200, { id: "x" })], {
      writePolicy: { writesEnabled: false, allowedAdAccountIds: ["act_111"] },
    });
    await expect(client.post("/555", { name: "x" }, { adAccountId: "act_111" })).rejects.toBeInstanceOf(
      WriteBlockedError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends exactly one request for an allowed paused copy", async () => {
    const { client, fetchMock, body: calledBody, init } = setup([jsonResponse(200, { copied_adset_id: "777" })]);
    const result = await client.post(
      "/900/copies",
      { status_option: "PAUSED", deep_copy: false },
      { adAccountId: "act_111", protectedIds: ["900"] },
    );
    expect(result).toEqual({ copied_adset_id: "777" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = calledBody();
    expect(body.get("status_option")).toBe("PAUSED");
    expect(body.toString()).not.toContain("ACTIVE");
    expect(init().method).toBe("POST");
  });

  it("encodes objects as JSON", async () => {
    const { client, body } = setup([jsonResponse(200, { id: "1" })]);
    await client.post("/act_111/ads", { status: "PAUSED", creative: { creative_id: "5" } }, { adAccountId: "act_111" });
    expect(body().get("creative")).toBe('{"creative_id":"5"}');
  });

  it("does not retry a write after a transient error, because its outcome is unknown", async () => {
    const { client, fetchMock } = setup([
      jsonResponse(500, { error: { message: "Please retry", code: 2, is_transient: true } }),
    ]);
    await expect(client.post("/555", { name: "x" }, { adAccountId: "act_111" })).rejects.toBeInstanceOf(MetaApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a write after throttling (Meta did not process it)", async () => {
    const { client, fetchMock } = setup([
      jsonResponse(400, { error: { message: "Too many calls", code: 17 } }),
      jsonResponse(200, { id: "1" }),
    ]);
    await expect(client.post("/555", { name: "x" }, { adAccountId: "act_111" })).resolves.toEqual({ id: "1" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a write after a network failure", async () => {
    const { client, fetchMock } = setup([new Error("socket hang up")]);
    await expect(client.post("/555", { name: "x" }, { adAccountId: "act_111" })).rejects.toBeInstanceOf(
      MetaNetworkError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("errors", () => {
  it("maps Meta's error details", async () => {
    const { client } = setup([
      jsonResponse(400, {
        error: {
          message: "Invalid parameter",
          type: "OAuthException",
          code: 100,
          error_subcode: 1885183,
          fbtrace_id: "AbCdEf",
          error_user_title: "Budget too low",
          error_user_msg: "Increase the budget.",
        },
      }),
    ]);
    const error = (await client.get("/555").catch((e) => e)) as MetaApiError;
    expect(error).toBeInstanceOf(MetaApiError);
    expect(error.code).toBe(100);
    expect(error.subcode).toBe(1885183);
    expect(error.fbtraceId).toBe("AbCdEf");
    expect(error.userTitle).toBe("Budget too low");
    expect(error.message).toContain("code 100/1885183");
  });

  it("recognises an expired or revoked login", async () => {
    const { client } = setup([jsonResponse(400, { error: { message: "Session expired", code: 190 } })]);
    const error = (await client.get("/me").catch((e) => e)) as MetaApiError;
    expect(error.isAuthError).toBe(true);
  });

  it("never puts the token or app secret in error messages", async () => {
    const { client } = setup([
      jsonResponse(400, {
        error: { message: `Bad token ${TOKEN} with access_token=${TOKEN} and ${SECRET}`, code: 190 },
      }),
      new Error(`connect failed for access_token=${TOKEN}`),
    ]);
    const apiError = (await client.get("/me").catch((e) => e)) as Error;
    expect(apiError.message).not.toContain(TOKEN);
    expect(apiError.message).not.toContain(SECRET);

    const netError = (await client.post("/555", { name: "x" }, { adAccountId: "act_111" }).catch((e) => e)) as Error;
    expect(netError).toBeInstanceOf(MetaNetworkError);
    expect(netError.message).not.toContain(TOKEN);
  });
});
