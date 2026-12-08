import { NextResponse, type NextRequest } from "next/server";
import { getConfig } from "@/config/env";
import { finishLogin, OAUTH_STATE_COOKIE, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/modules/identity";

/** Meta sends the browser back here after login. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const base = getConfig().appBaseUrl;

  let response: NextResponse;
  try {
    const outcome = await finishLogin({
      code: params.get("code") ?? undefined,
      state: params.get("state") ?? undefined,
      error: params.get("error") ?? undefined,
      expectedState: request.cookies.get(OAUTH_STATE_COOKIE)?.value,
    });

    if (outcome.kind === "signed_in" && outcome.sessionValue) {
      response = NextResponse.redirect(new URL("/", base));
      response.cookies.set(SESSION_COOKIE, outcome.sessionValue, {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_MAX_AGE_SECONDS,
      });
      if (outcome.longLivedExchange === "failed") {
        console.warn("[login] Long-lived token exchange failed; kept the original token.");
      }
    } else if (outcome.kind === "not_allowed") {
      const url = new URL("/login", base);
      url.searchParams.set("denied", "1");
      url.searchParams.set("meta_user_id", outcome.metaUserId);
      url.searchParams.set("name", outcome.name);
      response = NextResponse.redirect(url);
    } else {
      const url = new URL("/login", base);
      url.searchParams.set("error", outcome.kind === "error" ? outcome.reason : "unknown");
      response = NextResponse.redirect(url);
    }
  } catch (e) {
    // Meta or database failure. The message is already free of secrets.
    console.error("[login] Login failed:", (e as Error)?.message ?? e);
    const url = new URL("/login", base);
    url.searchParams.set("error", "meta_error");
    response = NextResponse.redirect(url);
  }

  response.cookies.set(OAUTH_STATE_COOKIE, "", { path: "/api/auth", maxAge: 0 });
  return response;
}
