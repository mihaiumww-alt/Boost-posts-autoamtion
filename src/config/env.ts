import { z } from "zod";

/**
 * App settings, read from environment variables (.env.local on your laptop).
 * Invalid or missing settings stop the app at startup with a list of the problems.
 * Error messages name the setting but never include its value.
 */

export type AppConfig = {
  databaseUrl: string;
  appBaseUrl: string;
  sessionSecret: string;
  tokenEncryptionKey: Buffer;
  meta: {
    appId: string;
    appSecret: string;
    loginConfigId: string;
    apiVersion: string;
    businessId: string;
    /** Meta user IDs allowed to sign in. Empty until you add yours in Step 8. */
    allowedUserIds: string[];
    /** Master switch for every write to Meta. Off unless set to exactly "true". */
    writesEnabled: boolean;
    /** The only ad accounts writes may touch, normalised to "act_<id>". */
    writeAdAccountIds: string[];
  };
};

export class ConfigError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid app settings:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "ConfigError";
  }
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const DIGITS = /^\d+$/;

const base64Key = (minBytes: number, exactBytes?: number) =>
  z.string().refine(
    (v) => {
      if (!BASE64.test(v)) return false;
      const len = Buffer.from(v, "base64").length;
      return exactBytes ? len === exactBytes : len >= minBytes;
    },
    {
      message: exactBytes
        ? `must be ${exactBytes} random bytes, base64-encoded`
        : `must be at least ${minBytes} random bytes, base64-encoded`,
    },
  );

const commaList = (itemPattern: RegExp, itemDescription: string) =>
  z
    .string()
    .optional()
    .transform((v) =>
      (v ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .refine((items) => items.every((i) => itemPattern.test(i)), {
      message: `must be a comma-separated list of ${itemDescription}`,
    });

const schema = z
  .object({
    DATABASE_URL: z
      .string()
      .regex(/^postgres(ql)?:\/\//, { message: "must start with postgres://" }),
    APP_BASE_URL: z
      .string()
      .regex(/^https?:\/\/[^/\s]+$/, { message: "must look like https://localhost:3000 (no trailing slash)" }),
    SESSION_SECRET: base64Key(32),
    TOKEN_ENCRYPTION_KEY: base64Key(32, 32),
    META_APP_ID: z.string().regex(DIGITS, { message: "must be digits only" }),
    META_APP_SECRET: z
      .string()
      .regex(/^\S{16,}$/, { message: "must be at least 16 characters, no spaces" }),
    META_LOGIN_CONFIG_ID: z.string().regex(DIGITS, { message: "must be digits only" }),
    META_API_VERSION: z.string().regex(/^v\d+\.\d+$/, { message: "must look like v26.0" }),
    META_BUSINESS_ID: z.string().regex(DIGITS, { message: "must be digits only" }),
    ALLOWED_META_USER_IDS: commaList(DIGITS, "numeric Meta user IDs"),
    META_WRITES_ENABLED: z
      .enum(["true", "false"], { message: 'must be "true" or "false"' })
      .default("false"),
    META_WRITE_AD_ACCOUNT_IDS: commaList(/^(act_)?\d+$/, "ad account IDs (act_123 or 123)"),
  })
  .superRefine((v, ctx) => {
    if (v.META_WRITES_ENABLED === "true" && v.META_WRITE_AD_ACCOUNT_IDS.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["META_WRITE_AD_ACCOUNT_IDS"],
        message: "must list at least one ad account when META_WRITES_ENABLED is true",
      });
    }
  });

/** Parses settings from the given source (process.env by default). Throws ConfigError. */
export function loadConfig(source: Record<string, string | undefined> = process.env): AppConfig {
  // Treat empty values ("NAME=") as missing.
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(source)) {
    if (typeof v === "string" && v.trim() !== "") cleaned[k] = v.trim();
  }

  const result = schema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => {
      const name = String(issue.path[0] ?? "settings");
      const missing = cleaned[name] === undefined && name !== "settings";
      return missing ? `${name} is missing` : `${name} ${issue.message}`;
    });
    throw new ConfigError([...new Set(problems)]);
  }

  const v = result.data;
  return {
    databaseUrl: v.DATABASE_URL,
    appBaseUrl: v.APP_BASE_URL,
    sessionSecret: v.SESSION_SECRET,
    tokenEncryptionKey: Buffer.from(v.TOKEN_ENCRYPTION_KEY, "base64"),
    meta: {
      appId: v.META_APP_ID,
      appSecret: v.META_APP_SECRET,
      loginConfigId: v.META_LOGIN_CONFIG_ID,
      apiVersion: v.META_API_VERSION,
      businessId: v.META_BUSINESS_ID,
      allowedUserIds: v.ALLOWED_META_USER_IDS,
      writesEnabled: v.META_WRITES_ENABLED === "true",
      writeAdAccountIds: v.META_WRITE_AD_ACCOUNT_IDS.map((id) =>
        id.startsWith("act_") ? id : `act_${id}`,
      ),
    },
  };
}

let cached: AppConfig | undefined;

/** The app's settings, validated once on first use. */
export function getConfig(): AppConfig {
  cached ??= loadConfig();
  return cached;
}
