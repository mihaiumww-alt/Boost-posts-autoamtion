import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getConfig } from "@/config/env";
import { getDb } from "@/db";
import {
  cacheAdAccounts,
  listAccessibleAdAccounts,
  type AccessibleAccounts,
} from "@/modules/account-catalog";
import { AccountList } from "./account-list";
import { SOURCE_LABELS } from "./labels";
import { getMetaClientForUser, getSessionUser, ReconnectRequiredError, SESSION_COOKIE } from "@/modules/identity";
import { MetaApiError } from "@/modules/meta-gateway";

function Reconnect({ message }: { message: string }) {
  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
      <p>{message}</p>
      <a href="/api/auth/login" className="mt-3 inline-block underline">
        Sign in with Facebook again
      </a>
    </div>
  );
}

async function AccountPicker() {
  await connection();
  const user = await getSessionUser((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) redirect("/login");

  let result: AccessibleAccounts;
  try {
    const client = await getMetaClientForUser(user.id);
    result = await listAccessibleAdAccounts(client, getConfig().meta.businessId);
  } catch (e) {
    if (e instanceof ReconnectRequiredError) return <Reconnect message={e.message} />;
    if (e instanceof MetaApiError && e.isAuthError) {
      return <Reconnect message="Facebook says your login is no longer valid." />;
    }
    if (e instanceof MetaApiError) {
      return (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-4 text-sm">
          <p>Facebook returned an error while listing ad accounts:</p>
          <p className="mt-2 font-mono">{e.userMessage ?? e.message}</p>
        </div>
      );
    }
    throw e;
  }

  await cacheAdAccounts(getDb(), result.accounts);

  if (result.accounts.length === 0) {
    return <p className="text-sm">Facebook didn&apos;t return any ad accounts you can access.</p>;
  }

  return (
    <div className="flex flex-col gap-8">
      <AccountList accounts={result.accounts} />
      {result.failedSources.length > 0 && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
          <p className="font-medium">Facebook refused some account lists:</p>
          <ul className="mt-2 list-disc pl-4">
            {result.failedSources.map((f) => (
              <li key={f.source}>
                {SOURCE_LABELS[f.source]}: <span className="font-mono">{f.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs opacity-60">
        Choosing an account here doesn&apos;t allow creating anything in it. The app only creates paused objects in the
        ad accounts listed in its safety settings.
      </p>
    </div>
  );
}

export default function NewBatchPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-6 p-6 pt-16">
      <Link href="/" className="text-sm opacity-70 hover:opacity-100">
        ← Back
      </Link>
      <div>
        <p className="text-xs uppercase tracking-wide opacity-60">Step 1 of the wizard</p>
        <h1 className="text-2xl font-semibold">Choose an ad account</h1>
      </div>
      <Suspense fallback={<p className="text-sm opacity-70">Loading ad accounts from Meta…</p>}>
        <AccountPicker />
      </Suspense>
    </main>
  );
}
