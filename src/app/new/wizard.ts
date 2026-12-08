import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { getConfig } from "@/config/env";
import { getAdAccount, type AdAccountSummary } from "@/modules/account-catalog";
import { getMetaClientForUser, getSessionUser, ReconnectRequiredError, SESSION_COOKIE } from "@/modules/identity";
import { MetaApiError, type MetaClient } from "@/modules/meta-gateway";

/** Server-side helpers shared by the wizard pages. */

export type Mode = "ad-set" | "campaign";

export const MODES: Record<Mode, { title: string; description: string }> = {
  "ad-set": {
    title: "Separate ad set",
    description: "Each post gets a paused copy of an ad set you choose, inside its existing campaign.",
  },
  campaign: {
    title: "Separate campaign",
    description: "Each post gets a paused copy of a campaign that has exactly one ad set.",
  },
};

export function parseMode(value: string): Mode {
  if (value === "ad-set" || value === "campaign") return value;
  notFound();
}

/**
 * Checks the session, gets a Meta client for this person, and re-checks with Meta that they can
 * use the ad account in the URL. Redirects to sign-in or the account picker when needed.
 */
export async function loadWizard(accountId: string): Promise<{ client: MetaClient; account: AdAccountSummary }> {
  await connection();
  const user = await getSessionUser((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) redirect("/login");
  if (!/^act_\d+$/.test(accountId)) notFound();

  let client: MetaClient;
  try {
    client = await getMetaClientForUser(user.id);
  } catch (e) {
    if (e instanceof ReconnectRequiredError) redirect("/new"); // the picker explains how to reconnect
    throw e;
  }

  let account: AdAccountSummary;
  try {
    account = await getAdAccount(client, accountId, getConfig().meta.businessId);
  } catch (e) {
    if (e instanceof MetaApiError && e.isAuthError) redirect("/new");
    if (e instanceof MetaApiError) notFound(); // no access to this account
    throw e;
  }
  if (!account.selectable) notFound();
  return { client, account };
}

/** Meta sends times like 2027-01-01T10:00:00+0100; JavaScript wants +01:00. */
export function formatMetaTime(value: string | null, timeZone: string): string | null {
  if (!value) return null;
  const date = new Date(value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  if (Number.isNaN(date.getTime())) return value;
  try {
    return date.toLocaleString("en-GB", { timeZone, dateStyle: "medium", timeStyle: "short" });
  } catch {
    return date.toISOString();
  }
}
