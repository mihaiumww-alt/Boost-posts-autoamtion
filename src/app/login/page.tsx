import { Suspense } from "react";

const ERRORS: Record<string, string> = {
  cancelled: "Login was cancelled on Facebook.",
  state_mismatch: "The login link expired or was opened in another browser. Please try again.",
  missing_code: "Facebook didn't return a login code. Please try again.",
  token_invalid: "Facebook returned a login that isn't valid. Please try again.",
  user_mismatch: "Facebook returned a login for a different account. Please try again.",
  meta_error: "Facebook or the database reported an error. Check the server log and try again.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Messages({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);

  if (one("denied")) {
    return (
      <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
        <p className="font-medium">{one("name") ?? "This account"} isn&apos;t on the team allowlist.</p>
        <p className="mt-2">
          Meta user ID: <code className="font-mono">{one("meta_user_id")}</code>
        </p>
        <p className="mt-2">
          An admin adds this ID to <code className="font-mono">ALLOWED_META_USER_IDS</code> in{" "}
          <code className="font-mono">.env.local</code> and restarts the app. Nothing about this account was stored.
        </p>
      </div>
    );
  }
  const error = one("error");
  if (error) {
    return (
      <div className="rounded-md border border-red-500/40 bg-red-500/10 p-4 text-sm">
        {ERRORS[error] ?? "Login failed. Please try again."}
      </div>
    );
  }
  return null;
}

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Boost Posts</h1>
      <p className="text-sm opacity-80">
        Creates paused Meta ads from existing posts. Nothing it creates can run until someone activates it in Ads
        Manager.
      </p>
      <Suspense fallback={null}>
        <Messages searchParams={searchParams} />
      </Suspense>
      <a
        href="/api/auth/login"
        className="rounded-md bg-blue-600 px-4 py-3 text-center font-medium text-white hover:bg-blue-700"
      >
        Continue with Facebook
      </a>
    </main>
  );
}
