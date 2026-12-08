import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DecryptError, decryptSecret, encryptSecret } from "./crypto";

const key = randomBytes(32);
const context = "meta-token:user-1";
const token = "EAAB-example-token-value";

describe("token encryption", () => {
  it("round-trips a value", () => {
    const stored = encryptSecret(token, key, context);
    expect(decryptSecret(stored, key, context)).toBe(token);
  });

  it("never stores the plaintext and differs on every call", () => {
    const a = encryptSecret(token, key, context);
    const b = encryptSecret(token, key, context);
    expect(a).not.toContain(token);
    expect(a).not.toBe(b);
  });

  it("detects tampering", () => {
    const stored = encryptSecret(token, key, context);
    const parts = stored.split(".");
    const ct = Buffer.from(parts[3], "base64url");
    ct[0] ^= 1;
    parts[3] = ct.toString("base64url");
    expect(() => decryptSecret(parts.join("."), key, context)).toThrow(DecryptError);
  });

  it("rejects the wrong key", () => {
    const stored = encryptSecret(token, key, context);
    expect(() => decryptSecret(stored, randomBytes(32), context)).toThrow(DecryptError);
  });

  it("rejects a value moved to a different context (another user's row)", () => {
    const stored = encryptSecret(token, key, context);
    expect(() => decryptSecret(stored, key, "meta-token:user-2")).toThrow(DecryptError);
  });

  it("rejects malformed input and wrong key sizes", () => {
    expect(() => decryptSecret("not-a-valid-value", key, context)).toThrow(DecryptError);
    expect(() => encryptSecret(token, randomBytes(16), context)).toThrow();
  });

  it("doesn't leak the value in error messages", () => {
    const stored = encryptSecret(token, key, context);
    try {
      decryptSecret(stored, randomBytes(32), context);
    } catch (e) {
      expect((e as Error).message).not.toContain(token);
    }
  });
});
