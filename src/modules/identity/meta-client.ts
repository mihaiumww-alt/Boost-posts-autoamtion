import { eq } from "drizzle-orm";
import { getConfig } from "@/config/env";
import { getDb, metaConnections } from "@/db";
import { decryptSecret } from "@/lib/crypto";
import { createMetaClient, type MetaClient } from "@/modules/meta-gateway";

/** The person's Facebook login is missing, expired or revoked: they must sign in again. */
export class ReconnectRequiredError extends Error {
  constructor() {
    super("Your Facebook connection has expired. Please sign in with Facebook again.");
    this.name = "ReconnectRequiredError";
  }
}

/**
 * A Meta client acting as this person, with their own token (decrypted only here, server-side).
 * Writes still go through the gateway's guard and the safety settings.
 */
export async function getMetaClientForUser(userId: string): Promise<MetaClient> {
  const config = getConfig();
  const [row] = await getDb()
    .select({
      encryptedToken: metaConnections.encryptedToken,
      status: metaConnections.status,
      expiresAt: metaConnections.expiresAt,
    })
    .from(metaConnections)
    .where(eq(metaConnections.userId, userId));

  if (!row || row.status !== "active") throw new ReconnectRequiredError();
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) throw new ReconnectRequiredError();

  const token = decryptSecret(row.encryptedToken, config.tokenEncryptionKey, `meta-token:${userId}`);
  return createMetaClient({
    apiVersion: config.meta.apiVersion,
    accessToken: token,
    appSecret: config.meta.appSecret,
    writePolicy: {
      writesEnabled: config.meta.writesEnabled,
      allowedAdAccountIds: config.meta.writeAdAccountIds,
    },
  });
}
