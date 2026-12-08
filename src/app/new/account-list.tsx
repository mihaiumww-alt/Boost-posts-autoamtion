"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { AdAccountSummary } from "@/modules/account-catalog";
import { SOURCE_LABELS } from "./labels";

const GROUPS: { ownership: AdAccountSummary["ownership"]; title: string }[] = [
  { ownership: "portfolio", title: "Owned by your business portfolio" },
  { ownership: "other_business", title: "Owned by other businesses" },
  { ownership: "no_business", title: "Not in any business (personal)" },
];

/** Searchable account list. Filtering happens in the browser; access was already checked on the server. */
export function AccountList({ accounts }: { accounts: AdAccountSummary[] }) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return accounts;
    return accounts.filter((a) => {
      const haystack = [a.name, a.id, a.id.replace(/^act_/, ""), a.businessName ?? ""].join(" ").toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
  }, [accounts, query]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <label htmlFor="account-search" className="text-xs opacity-60">
          Search by account name, ID or owner
        </label>
        <input
          id="account-search"
          type="search"
          autoFocus
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Account name, ID or owner"
          className="rounded-md border border-current/30 bg-transparent px-3 py-2 text-sm outline-none focus:border-blue-500"
        />
        <p className="text-xs opacity-50" aria-live="polite">
          {query ? `${filtered.length} of ${accounts.length} accounts` : `${accounts.length} accounts`}
        </p>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm opacity-70">No accounts match &quot;{query}&quot;.</p>
      ) : (
        GROUPS.map((g) => {
          const items = filtered.filter((a) => a.ownership === g.ownership);
          if (items.length === 0) return null;
          return (
            <section key={g.ownership} className="flex flex-col gap-2">
              <h2 className="text-xs font-medium uppercase tracking-wide opacity-60">
                {g.title} ({items.length})
              </h2>
              <ul className="flex flex-col gap-2">
                {items.map((a) => (
                  <li key={a.id}>
                    <AccountRow account={a} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}

function AccountRow({ account: a }: { account: AdAccountSummary }) {
  const details = (
    <>
      <span>
        <span className="font-medium">{a.name}</span>
        <span className="ml-2 font-mono text-xs opacity-60">{a.id}</span>
        {a.ownership === "other_business" && (
          <span className="block text-xs opacity-60">Owner: {a.businessName ?? a.businessId}</span>
        )}
        <span className="block text-xs opacity-50">
          Found via: {a.sources.map((src) => SOURCE_LABELS[src]).join(", ")}
        </span>
      </span>
      <span className="text-right text-xs opacity-70">
        {a.selectable ? `${a.currency} · ${a.timezone}` : `${a.statusLabel}: can't be used`}
      </span>
    </>
  );
  return a.selectable ? (
    <Link
      href={`/new/${a.id}`}
      className="flex items-center justify-between gap-4 rounded-md border border-current/20 p-4 hover:bg-current/5"
    >
      {details}
    </Link>
  ) : (
    <div className="flex items-center justify-between gap-4 rounded-md border border-current/10 p-4 opacity-50">
      {details}
    </div>
  );
}
