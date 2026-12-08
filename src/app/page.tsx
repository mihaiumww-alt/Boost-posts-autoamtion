import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getSessionUser, SESSION_COOKIE } from "@/modules/identity";

const formatDate = (d: Date) =>
  d.toLocaleString("en-GB", { timeZone: "Europe/Bucharest", dateStyle: "medium", timeStyle: "short" });

async function Account() {
  // Always per request: the session check reads the current time and the database.
  await connection();
  const user = await getSessionUser((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) redirect("/login");

  const c = user.connection;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-lg">
          Signed in as <span className="font-semibold">{user.name}</span>
        </p>
        <p className="text-sm opacity-70">
          Meta user ID <code className="font-mono">{user.metaUserId}</code>
        </p>
      </div>

      <section className="rounded-md border border-current/20 p-4 text-sm">
        <h2 className="mb-2 font-medium">Facebook connection</h2>
        {c ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="opacity-70">Status</dt>
            <dd>{c.status}</dd>
            <dt className="opacity-70">Expires</dt>
            <dd>{c.expiresAt ? formatDate(c.expiresAt) : "No expiry reported by Meta"}</dd>
            <dt className="opacity-70">Permissions</dt>
            <dd className="font-mono">{c.grantedScopes.length ? c.grantedScopes.join(", ") : "none reported"}</dd>
          </dl>
        ) : (
          <p>No Facebook connection stored.</p>
        )}
      </section>

      <Link
        href="/new"
        className="rounded-md bg-blue-600 px-4 py-3 text-center font-medium text-white hover:bg-blue-700"
      >
        Create paused ads →
      </Link>

      <form action="/api/auth/logout" method="post">
        <button type="submit" className="rounded-md border border-current/30 px-4 py-2 text-sm hover:bg-current/10">
          Sign out
        </button>
      </form>
    </div>
  );
}

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-8 p-6 pt-16">
      <h1 className="text-2xl font-semibold">Boost Posts</h1>
      <Suspense fallback={<p className="text-sm opacity-70">Loading…</p>}>
        <Account />
      </Suspense>
    </main>
  );
}
