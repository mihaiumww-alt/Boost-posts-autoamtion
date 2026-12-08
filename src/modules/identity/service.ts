import { eq } from "drizzle-orm";
import { getConfig } from "@/config/env";
import { getDb, metaConnections, users } from "@/db";
import { encryptSecret } from "@/lib/crypto";
import {
  buildLoginDialogUrl,
  createMetaClient,
  exchangeCodeForToken,
  exchangeForLongLivedToken,
  inspectToken,
  type OAuthApp,
} from "@/modules/meta-gateway";
import { completeLogin, type LoginInput, type LoginOutcome } from "./login";
import { newOAuthState, openSession, sealSession } from "./session";

/** Wires the login decisions to Meta, the database and the app settings. */

function oauthApp(): OAuthApp {
  const config = getConfig();
  return {
    apiVersion: config.meta.apiVersion,
    appId: config.meta.appId,
    appSecret: config.meta.appSecret,
    loginConfigId: config.meta.loginConfigId,
    redirectUri: `${config.appBaseUrl}/api/auth/callback`,
  };
}

export function startLogin(): { url: string; state: string } {
  const state = newOAuthState();
  return { url: buildLoginDialogUrl(oauthApp(), state), state };
}

export async function finishLogin(input: LoginInput): Promise<LoginOutcome & { sessionValue?: string }> {
  const config = getConfig();
  const app = oauthApp();
  const db = getDb();

  const outcome = await completeLogin(input, config.meta.allowedUserIds, {
    exchangeCode: (code) => exchangeCodeForToken(app, code),
    exchangeLongLived: (token) => exchangeForLongLivedToken(app, token),
    inspectToken: (token) => inspectToken(app, token),
    fetchMe: async (token) => {
      const client = createMetaClient({
        apiVersion: app.apiVersion,
        accessToken: token,
        appSecret: app.appSecret,
        writePolicy: { writesEnabled: false, allowedAdAccountIds: [] },
      });
      return client.get<{ id: string; name: string }>("/me", { fields: "id,name" });
    },
    saveUserAndToken: async (s) =>
      db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({ metaUserId: s.metaUserId, name: s.name })
          .onConflictDoUpdate({ target: users.metaUserId, set: { name: s.name } })
          .returning({ id: users.id });
        const encryptedToken = encryptSecret(s.accessToken, config.tokenEncryptionKey, `meta-token:${user.id}`);
        const values = {
          encryptedToken,
          grantedScopes: s.scopes,
          expiresAt: s.expiresAt,
          status: "active" as const,
          updatedAt: new Date(),
        };
        await tx
          .insert(metaConnections)
          .values({ userId: user.id, ...values })
          .onConflictDoUpdate({ target: metaConnections.userId, set: values });
        return { userId: user.id };
      }),
  });

  if (outcome.kind === "signed_in") {
    return { ...outcome, sessionValue: sealSession(outcome.userId, config.sessionSecret) };
  }
  return outcome;
}

export type SessionUser = {
  id: string;
  name: string;
  metaUserId: string;
  connection: { status: "active" | "expired" | "revoked"; expiresAt: Date | null; grantedScopes: string[] } | null;
};

/** The signed-in user for a session cookie, or null. Never returns the token. */
export async function getSessionUser(cookieValue: string | undefined): Promise<SessionUser | null> {
  const config = getConfig();
  const userId = openSession(cookieValue, config.sessionSecret);
  if (!userId) return null;

  const [row] = await getDb()
    .select({
      id: users.id,
      name: users.name,
      metaUserId: users.metaUserId,
      status: metaConnections.status,
      expiresAt: metaConnections.expiresAt,
      grantedScopes: metaConnections.grantedScopes,
    })
    .from(users)
    .leftJoin(metaConnections, eq(metaConnections.userId, users.id))
    .where(eq(users.id, userId));
  if (!row) return null;

  // Someone removed from the allowlist loses access immediately.
  if (!config.meta.allowedUserIds.includes(row.metaUserId)) return null;

  const expired = row.expiresAt !== null && row.expiresAt.getTime() <= Date.now();
  return {
    id: row.id,
    name: row.name,
    metaUserId: row.metaUserId,
    connection: row.status
      ? {
          status: expired ? "expired" : row.status,
          expiresAt: row.expiresAt,
          grantedScopes: row.grantedScopes ?? [],
        }
      : null,
  };
}
