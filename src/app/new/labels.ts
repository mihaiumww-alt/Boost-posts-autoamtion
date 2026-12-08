import type { AccountSource } from "@/modules/account-catalog";

/** Shared by the server page and the client-side list (a "use client" file can't export plain values to the server). */
export const SOURCE_LABELS: Record<AccountSource, string> = {
  personal: "your access",
  portfolio_owned: "portfolio: owned",
  portfolio_client: "portfolio: client account",
};
