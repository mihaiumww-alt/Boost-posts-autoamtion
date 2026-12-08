import { statesMatch } from "./session";

/**
 * The login callback's decisions, kept free of HTTP and database code so it can be tested.
 * A person not on the allowlist is turned away and nothing about them is stored.
 */

export type LoginDeps = {
  exchangeCode(code: string): Promise<{ accessToken: string }>;
  exchangeLongLived(token: string): Promise<{ accessToken: string }>;
  inspectToken(token: string): Promise<{ isValid: boolean; userId: string | null; scopes: string[]; expiresAt: Date | null }>;
  fetchMe(token: string): Promise<{ id: string; name: string }>;
  saveUserAndToken(input: {
    metaUserId: string;
    name: string;
    accessToken: string;
    scopes: string[];
    expiresAt: Date | null;
  }): Promise<{ userId: string }>;
};

export type LoginInput = {
  code?: string;
  state?: string;
  expectedState?: string;
  /** Set by Meta when the person cancels or declines. */
  error?: string;
};

export type LoginOutcome =
  | { kind: "signed_in"; userId: string; longLivedExchange: "ok" | "failed" }
  | { kind: "not_allowed"; metaUserId: string; name: string }
  | { kind: "error"; reason: "cancelled" | "state_mismatch" | "missing_code" | "token_invalid" | "user_mismatch" };

export async function completeLogin(
  input: LoginInput,
  allowedUserIds: string[],
  deps: LoginDeps,
): Promise<LoginOutcome> {
  if (input.error) return { kind: "error", reason: "cancelled" };
  if (!statesMatch(input.state, input.expectedState)) return { kind: "error", reason: "state_mismatch" };
  if (!input.code) return { kind: "error", reason: "missing_code" };

  const first = await deps.exchangeCode(input.code);

  // Whether this is needed for Facebook Login for Business user tokens is verified in Step 8 (R12).
  let token = first.accessToken;
  let longLivedExchange: "ok" | "failed" = "ok";
  try {
    token = (await deps.exchangeLongLived(first.accessToken)).accessToken;
  } catch {
    longLivedExchange = "failed";
  }

  const info = await deps.inspectToken(token);
  if (!info.isValid) return { kind: "error", reason: "token_invalid" };

  const me = await deps.fetchMe(token);
  if (info.userId && info.userId !== me.id) return { kind: "error", reason: "user_mismatch" };

  if (!allowedUserIds.includes(me.id)) return { kind: "not_allowed", metaUserId: me.id, name: me.name };

  const { userId } = await deps.saveUserAndToken({
    metaUserId: me.id,
    name: me.name,
    accessToken: token,
    scopes: info.scopes,
    expiresAt: info.expiresAt,
  });
  return { kind: "signed_in", userId, longLivedExchange };
}
