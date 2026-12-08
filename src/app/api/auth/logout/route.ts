import { NextResponse } from "next/server";
import { getConfig } from "@/config/env";
import { SESSION_COOKIE } from "@/modules/identity";

/** Signs out (POST only, so a link elsewhere can't sign you out). */
export async function POST() {
  const response = NextResponse.redirect(new URL("/login", getConfig().appBaseUrl), 303);
  response.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return response;
}
