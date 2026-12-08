import { connection, NextResponse } from "next/server";
import { OAUTH_STATE_COOKIE, startLogin, STATE_MAX_AGE_SECONDS } from "@/modules/identity";

/** Starts Facebook Login: remembers a random state in a cookie and sends the browser to Meta. */
export async function GET() {
  // Run on every request: each login needs its own random state, never a value fixed at build time.
  await connection();
  const { url, state } = startLogin();
  const response = NextResponse.redirect(url);
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/auth",
    maxAge: STATE_MAX_AGE_SECONDS,
  });
  return response;
}
