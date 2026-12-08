import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./env";

const key32 = Buffer.alloc(32, 7).toString("base64");
const SECRET = "s3cr3t-app-secret-value-0123456789";

const valid = {
  DATABASE_URL: "postgres://app:app@localhost:5432/boost",
  APP_BASE_URL: "https://localhost:3000",
  SESSION_SECRET: key32,
  TOKEN_ENCRYPTION_KEY: key32,
  META_APP_ID: "1234567890",
  META_APP_SECRET: SECRET,
  META_LOGIN_CONFIG_ID: "9876543210",
  META_API_VERSION: "v26.0",
  META_BUSINESS_ID: "1111111111",
};

function problemsFor(source: Record<string, string | undefined>): string[] {
  try {
    loadConfig(source);
  } catch (e) {
    if (e instanceof ConfigError) return e.problems;
    throw e;
  }
  return [];
}

describe("loadConfig", () => {
  it("accepts a complete set of settings", () => {
    const config = loadConfig(valid);
    expect(config.meta.apiVersion).toBe("v26.0");
    expect(config.tokenEncryptionKey).toHaveLength(32);
  });

  it("keeps Meta writes off by default, with no write accounts", () => {
    const config = loadConfig(valid);
    expect(config.meta.writesEnabled).toBe(false);
    expect(config.meta.writeAdAccountIds).toEqual([]);
    expect(config.meta.allowedUserIds).toEqual([]);
  });

  it("names every missing setting", () => {
    const problems = problemsFor({ ...valid, META_APP_SECRET: undefined, META_APP_ID: "" });
    expect(problems).toContain("META_APP_SECRET is missing");
    expect(problems).toContain("META_APP_ID is missing");
  });

  it("never includes a setting's value in error messages", () => {
    let message = "";
    try {
      loadConfig({ ...valid, META_APP_SECRET: "short secret", META_API_VERSION: "26" });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain("META_APP_SECRET");
    expect(message).not.toContain("short secret");
    expect(message).not.toContain(SECRET);
  });

  it("rejects an encryption key that isn't exactly 32 bytes", () => {
    const problems = problemsFor({ ...valid, TOKEN_ENCRYPTION_KEY: Buffer.alloc(16).toString("base64") });
    expect(problems.join()).toContain("TOKEN_ENCRYPTION_KEY");
  });

  it('enables writes only for exactly "true"', () => {
    expect(problemsFor({ ...valid, META_WRITES_ENABLED: "yes" }).join()).toContain("META_WRITES_ENABLED");
    expect(problemsFor({ ...valid, META_WRITES_ENABLED: "TRUE" }).join()).toContain("META_WRITES_ENABLED");
    expect(loadConfig({ ...valid, META_WRITES_ENABLED: "false" }).meta.writesEnabled).toBe(false);
  });

  it("refuses to enable writes without an ad account allowlist", () => {
    const problems = problemsFor({ ...valid, META_WRITES_ENABLED: "true" });
    expect(problems.join()).toContain("META_WRITE_AD_ACCOUNT_IDS");
  });

  it("normalises write ad account IDs to act_<id>", () => {
    const config = loadConfig({
      ...valid,
      META_WRITES_ENABLED: "true",
      META_WRITE_AD_ACCOUNT_IDS: "123, act_456",
    });
    expect(config.meta.writesEnabled).toBe(true);
    expect(config.meta.writeAdAccountIds).toEqual(["act_123", "act_456"]);
  });

  it("parses the allowlist of Meta user IDs", () => {
    const config = loadConfig({ ...valid, ALLOWED_META_USER_IDS: "111, 222" });
    expect(config.meta.allowedUserIds).toEqual(["111", "222"]);
    expect(problemsFor({ ...valid, ALLOWED_META_USER_IDS: "111, abc" }).join()).toContain(
      "ALLOWED_META_USER_IDS",
    );
  });
});
