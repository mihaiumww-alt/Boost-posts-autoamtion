import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getConfig } from "@/config/env";
import { listAccessibleAdAccounts } from "@/modules/account-catalog";
import { getMetaClientForUser, getSessionUser, ReconnectRequiredError, SESSION_COOKIE } from "@/modules/identity";
import type { MetaClient } from "@/modules/meta-gateway";

type Params = Promise<{ accountId: string }>;

async function ChosenAccount({ params }: { params: Params }) {
  await connection();
  const user = await getSessionUser((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) redirect("/login");

  const { accountId } = await params;
  // Re-check with Meta that this person can still use this account.
  let client: MetaClient;
  try {
    client = await getMetaClientForUser(user.id);
  } catch (e) {
    // The account picker explains how to reconnect.
    if (e instanceof ReconnectRequiredError) redirect("/new");
    throw e;
  }
  const { accounts } = await listAccessibleAdAccounts(client, getConfig().meta.businessId);
  const account = accounts.find((a) => a.id === accountId && a.selectable);
  if (!account) notFound();

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border border-current/20 p-4">
        <p className="font-medium">{account.name}</p>
        <p className="font-mono text-xs opacity-60">{account.id}</p>
        <p className="mt-1 text-sm opacity-70">
          {account.currency} · {account.timezone}
        </p>
        <p className="mt-1 text-xs opacity-60">
          {account.ownership === "portfolio"
            ? "Owned by your business portfolio"
            : account.ownership === "other_business"
              ? `Owned by ${account.businessName ?? account.businessId}`
              : "Not in any business (personal)"}
        </p>
      </div>
      <p className="text-sm opacity-70">Next: choose a separate ad set or a separate campaign (built in Step 10).</p>
    </div>
  );
}

export default function AccountChosenPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-6 p-6 pt-16">
      <Link href="/new" className="text-sm opacity-70 hover:opacity-100">
        ← Choose another account
      </Link>
      <h1 className="text-2xl font-semibold">Ad account</h1>
      <Suspense fallback={<p className="text-sm opacity-70">Checking access…</p>}>
        <ChosenAccount params={params} />
      </Suspense>
    </main>
  );
}
