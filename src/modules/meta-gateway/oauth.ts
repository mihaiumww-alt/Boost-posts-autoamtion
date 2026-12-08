import { MetaNetworkError, toMetaApiError } from "./errors";
import { makeRedactor } from "./redact";

/**
 * Facebook Login for Business (user access token flow), per Meta's manual login flow docs:
 * login dialog -> code -> /oauth/access_token -> (long-lived exchange) -> /debug_token.
 * The redirect URI must be identical in the dialog and in the code exchange.
 */

const DIALOG_BASE = "https://www.facebook.com";
const GRAPH_BASE = "https://graph.facebook.com";

export type OAuthApp = {
  apiVersion: string;
  appId: string;
  appSecret: string;
  loginConfigId: string;
  redirectUri: string;
};

export type TokenResult = { accessToken: string; expiresInSeconds: number | null };

export type TokenInfo = {
  isValid: boolean;
  userId: string | null;
  scopes: string[];
  /** null when Meta reports no expiry (0). */
  expiresAt: Date | null;
  dataAccessExpiresAt: Date | null;
};

export function buildLoginDialogUrl(app: OAuthApp, state: string): string {
  const url = new URL(`${DIALOG_BASE}/${app.apiVersion}/dialog/oauth`);
  url.searchParams.set("client_id", app.appId);
  url.searchParams.set("redirect_uri", app.redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("config_id", app.loginConfigId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("override_default_response_type", "true");
  return url.toString();
}

async function getJson(url: URL, secrets: string[], doFetch: typeof fetch): Promise<Record<string, unknown>> {
  const clean = makeRedactor(secrets);
  let response: Response;
  try {
    response = await doFetch(url, { method: "GET" });
  } catch (e) {
    throw new MetaNetworkError(clean(`Could not reach Meta: ${(e as Error)?.message ?? e}`));
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const hasError = typeof body === "object" && body !== null && "error" in body;
  if (!response.ok || hasError || typeof body !== "object" || body === null) {
    throw toMetaApiError(response.status, body, clean);
  }
  return body as Record<string, unknown>;
}

function toTokenResult(body: Record<string, unknown>): TokenResult {
  if (typeof body.access_token !== "string") throw new Error("Meta returned no access token.");
  return {
    accessToken: body.access_token,
    expiresInSeconds: typeof body.expires_in === "number" ? body.expires_in : null,
  };
}

export async function exchangeCodeForToken(
  app: OAuthApp,
  code: string,
  doFetch: typeof fetch = globalThis.fetch,
): Promise<TokenResult> {
  const url = new URL(`${GRAPH_BASE}/${app.apiVersion}/oauth/access_token`);
  url.searchParams.set("client_id", app.appId);
  url.searchParams.set("redirect_uri", app.redirectUri);
  url.searchParams.set("client_secret", app.appSecret);
  url.searchParams.set("code", code);
  return toTokenResult(await getJson(url, [app.appSecret, code], doFetch));
}

export async function exchangeForLongLivedToken(
  app: OAuthApp,
  token: string,
  doFetch: typeof fetch = globalThis.fetch,
): Promise<TokenResult> {
  const url = new URL(`${GRAPH_BASE}/${app.apiVersion}/oauth/access_token`);
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", app.appId);
  url.searchParams.set("client_secret", app.appSecret);
  url.searchParams.set("fb_exchange_token", token);
  return toTokenResult(await getJson(url, [app.appSecret, token], doFetch));
}

const toDate = (seconds: unknown) =>
  typeof seconds === "number" && seconds > 0 ? new Date(seconds * 1000) : null;

/** Asks Meta who the token belongs to, which permissions it carries and when it expires. */
export async function inspectToken(
  app: OAuthApp,
  token: string,
  doFetch: typeof fetch = globalThis.fetch,
): Promise<TokenInfo> {
  const url = new URL(`${GRAPH_BASE}/${app.apiVersion}/debug_token`);
  url.searchParams.set("input_token", token);
  url.searchParams.set("access_token", `${app.appId}|${app.appSecret}`);
  const body = await getJson(url, [app.appSecret, token], doFetch);
  const data = (typeof body.data === "object" && body.data !== null ? body.data : {}) as Record<string, unknown>;
  return {
    isValid: data.is_valid === true,
    userId: typeof data.user_id === "string" ? data.user_id : null,
    scopes: Array.isArray(data.scopes) ? data.scopes.filter((s): s is string => typeof s === "string") : [],
    expiresAt: toDate(data.expires_at),
    dataAccessExpiresAt: toDate(data.data_access_expires_at),
  };
}
