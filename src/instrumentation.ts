/**
 * Runs once when the Next.js server starts. Validates all settings so a missing or
 * malformed value stops the app immediately, naming the setting (never its value).
 * Skipped during `next build`, so CI can build without real secrets.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { getConfig } = await import("./config/env");
  getConfig();
}
