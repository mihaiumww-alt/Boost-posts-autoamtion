import { describe, expect, it, vi } from "vitest";
import { MetaApiError } from "./errors";
import { buildLoginDialogUrl, exchangeCodeForToken, exchangeForLongLivedToken, inspectToken, type OAuthApp } from "./oauth";

/** Simulated Meta responses: these prove our request building and parsing, not Meta's behaviour. */

const app: OAuthApp = {
  apiVersion: "v26.0",
  appId: "123456",
  appSecret: "app-secret-value-0123456789abcdef",
  loginConfigId: "998877",
  redirectUri: "https://localhost:3000/api/auth/callback",
};

const CODE = "AQBx7exampleLoginCode0123456789";

const respond = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

describe("login dialog", () => {
  it("builds the Facebook Login for Business URL", () => {
    const url = new URL(buildLoginDialogUrl(app, "state-abc"));
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/v26.0/dialog/oauth");
    expect(url.searchParams.get("client_id")).toBe("123456");
    expect(url.searchParams.get("redirect_uri")).toBe(app.redirectUri);
    expect(url.searchParams.get("state")).toBe("state-abc");
    expect(url.searchParams.get("config_id")).toBe("998877");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.has("client_secret")).toBe(false);
  });
});

describe("token exchange", () => {
  it("exchanges the code with the same redirect URI", async () => {
    const fetchMock = respond(200, { access_token: "EAAshort", token_type: "bearer", expires_in: 5000 });
    await expect(exchangeCodeForToken(app, "code-1", fetchMock)).resolves.toEqual({
      accessToken: "EAAshort",
      expiresInSeconds: 5000,
    });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe("/v26.0/oauth/access_token");
    expect(url.searchParams.get("redirect_uri")).toBe(app.redirectUri);
    expect(url.searchParams.get("code")).toBe("code-1");
  });

  it("requests a long-lived token", async () => {
    const fetchMock = respond(200, { access_token: "EAAlong", expires_in: 5_184_000 });
    await expect(exchangeForLongLivedToken(app, "EAAshort", fetchMock)).resolves.toEqual({
      accessToken: "EAAlong",
      expiresInSeconds: 5_184_000,
    });
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get("grant_type")).toBe("fb_exchange_token");
  });

  it("never puts the app secret or code in errors", async () => {
    const fetchMock = respond(400, {
      error: { message: `Bad code ${CODE} for secret ${app.appSecret}`, code: 100, error_subcode: 36008 },
    });
    const error = (await exchangeCodeForToken(app, CODE, fetchMock).catch((e) => e)) as MetaApiError;
    expect(error).toBeInstanceOf(MetaApiError);
    expect(error.subcode).toBe(36008);
    expect(error.message).not.toContain(app.appSecret);
    expect(error.message).not.toContain(CODE);
  });
});

describe("token inspection", () => {
  it("reads user, permissions and expiry", async () => {
    const fetchMock = respond(200, {
      data: { is_valid: true, user_id: "555", scopes: ["ads_read", "ads_management"], expires_at: 1_800_000_000, data_access_expires_at: 0 },
    });
    const info = await inspectToken(app, "EAAlong", fetchMock);
    expect(info).toEqual({
      isValid: true,
      userId: "555",
      scopes: ["ads_read", "ads_management"],
      expiresAt: new Date(1_800_000_000 * 1000),
      dataAccessExpiresAt: null,
    });
  });
});
