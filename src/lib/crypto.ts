import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encrypts secrets (Meta access tokens) for storage, with AES-256-GCM.
 *
 * `context` binds the ciphertext to where it is stored (e.g. "meta-token:<userId>"),
 * so a value copied into another user's row can't be decrypted there.
 * Format: "v1.<iv>.<auth tag>.<ciphertext>", each part base64url.
 */

const VERSION = "v1";
const IV_BYTES = 12;

export class DecryptError extends Error {
  constructor() {
    super("Could not decrypt the stored value.");
    this.name = "DecryptError";
  }
}

function checkKey(key: Buffer) {
  if (key.length !== 32) throw new Error("Encryption key must be 32 bytes.");
}

export function encryptSecret(plaintext: string, key: Buffer, context: string): string {
  checkKey(key);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv, tag, ciphertext].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function decryptSecret(payload: string, key: Buffer, context: string): string {
  checkKey(key);
  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) throw new DecryptError();
  try {
    const [iv, tag, ciphertext] = parts.slice(1).map((p) => Buffer.from(p, "base64url"));
    if (iv.length !== IV_BYTES) throw new DecryptError();
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(Buffer.from(context, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    throw new DecryptError();
  }
}
