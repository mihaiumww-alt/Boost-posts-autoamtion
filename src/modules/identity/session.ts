import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

/** Session cookie: the signed-in user's ID and an expiry, encrypted with SESSION_SECRET. */

export const SESSION_COOKIE = "bp_session";
export const OAUTH_STATE_COOKIE = "bp_oauth_state";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const STATE_MAX_AGE_SECONDS = 10 * 60;

const sessionKey = (secret: string) => createHash("sha256").update(secret, "utf8").digest();

export function sealSession(userId: string, secret: string, now = Date.now()): string {
  const payload = JSON.stringify({ u: userId, e: now + SESSION_MAX_AGE_SECONDS * 1000 });
  return encryptSecret(payload, sessionKey(secret), "session");
}

/** Returns the user ID, or null when the cookie is missing, tampered with or expired. */
export function openSession(value: string | undefined, secret: string, now = Date.now()): string | null {
  if (!value) return null;
  try {
    const { u, e } = JSON.parse(decryptSecret(value, sessionKey(secret), "session")) as { u?: unknown; e?: unknown };
    if (typeof u !== "string" || typeof e !== "number" || e <= now) return null;
    return u;
  } catch {
    return null;
  }
}

/** A random value that ties the login callback to the browser that started the login. */
export function newOAuthState(): string {
  return randomBytes(32).toString("base64url");
}

export function statesMatch(received: string | undefined, expected: string | undefined): boolean {
  if (!received || !expected) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
