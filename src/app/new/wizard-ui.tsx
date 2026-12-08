import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { MetaApiError } from "@/modules/meta-gateway";

/** Page frame for every wizard step. The content loads per request inside Suspense. */
export function WizardShell({
  step,
  title,
  back,
  children,
}: {
  step: string;
  title: string;
  back: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-6 p-6 pt-16">
      <Link href={back.href} className="text-sm opacity-70 hover:opacity-100">
        ← {back.label}
      </Link>
      <div>
        <p className="text-xs uppercase tracking-wide opacity-60">{step}</p>
        <h1 className="text-2xl font-semibold">{title}</h1>
      </div>
      <Suspense fallback={<p className="text-sm opacity-70">Loading from Meta…</p>}>{children}</Suspense>
    </main>
  );
}

export function AccountBadge({ name, id, timezone }: { name: string; id: string; timezone: string }) {
  return (
    <p className="text-sm opacity-70">
      <span className="font-medium">{name}</span> <span className="font-mono text-xs">{id}</span> · times in {timezone}
    </p>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return <div className="rounded-md border border-red-500/40 bg-red-500/10 p-4 text-sm">{children}</div>;
}

export function WarningBox({ children }: { children: ReactNode }) {
  return <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">{children}</div>;
}

/** Shows Meta's own message for a failed read. */
export function metaErrorMessage(e: unknown): string | null {
  return e instanceof MetaApiError ? (e.userMessage ?? e.message) : null;
}
