import { sql } from "drizzle-orm";
import { adAccountRefs, type Db } from "@/db";
import type { AdAccountSummary } from "./accounts";

/** Caches account details. Access is always re-checked with Meta; the cache is never trusted for that. */
export async function cacheAdAccounts(db: Db, accounts: AdAccountSummary[]): Promise<void> {
  if (accounts.length === 0) return;
  await db
    .insert(adAccountRefs)
    .values(
      accounts.map((a) => ({
        metaAccountId: a.id,
        name: a.name,
        currency: a.currency,
        timezone: a.timezone,
        owningBusinessId: a.businessId,
        refreshedAt: new Date(),
      })),
    )
    .onConflictDoUpdate({
      target: adAccountRefs.metaAccountId,
      set: {
        name: sql`excluded.name`,
        currency: sql`excluded.currency`,
        timezone: sql`excluded.timezone`,
        owningBusinessId: sql`excluded.owning_business_id`,
        refreshedAt: sql`excluded.refreshed_at`,
      },
    });
}
