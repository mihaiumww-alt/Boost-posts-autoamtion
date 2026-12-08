"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

export type ListItem = {
  key: string;
  /** null = shown but can't be chosen. */
  href: string | null;
  title: string;
  idText?: string;
  lines?: string[];
  right?: string;
};

/** A list with a search box that filters by title, ID and detail lines, in the browser. */
export function SearchableList({ items, noun, empty }: { items: ListItem[]; noun: string; empty: string }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return items;
    return items.filter((i) => {
      const haystack = [i.title, i.idText ?? "", ...(i.lines ?? [])].join(" ").toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
  }, [items, query]);

  if (items.length === 0) return <p className="text-sm opacity-70">{empty}</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <input
          type="search"
          autoFocus
          autoComplete="off"
          aria-label={`Search ${noun}`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${noun} by name or ID`}
          className="rounded-md border border-current/30 bg-transparent px-3 py-2 text-sm outline-none focus:border-blue-500"
        />
        <p className="text-xs opacity-50" aria-live="polite">
          {query ? `${filtered.length} of ${items.length} ${noun}` : `${items.length} ${noun}`}
        </p>
      </div>
      {filtered.length === 0 ? (
        <p className="text-sm opacity-70">Nothing matches &quot;{query}&quot;.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {filtered.map((i) => {
            const body = (
              <>
                <span>
                  <span className="font-medium">{i.title}</span>
                  {i.idText && <span className="ml-2 font-mono text-xs opacity-60">{i.idText}</span>}
                  {i.lines?.map((l, n) => (
                    <span key={n} className="block text-xs opacity-60">
                      {l}
                    </span>
                  ))}
                </span>
                {i.right && <span className="text-right text-xs opacity-70">{i.right}</span>}
              </>
            );
            return (
              <li key={i.key}>
                {i.href ? (
                  <Link
                    href={i.href}
                    className="flex items-center justify-between gap-4 rounded-md border border-current/20 p-4 hover:bg-current/5"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center justify-between gap-4 rounded-md border border-current/10 p-4 opacity-50">
                    {body}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
