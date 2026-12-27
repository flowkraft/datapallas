/**
 * Runs once when the portal starts (the Next.js instrumentation hook), before it answers anybody. It opens the database, so the
 * tables and the demo data are there from the start: billing-portal-bkend reads the same file and may well come before the first
 * visitor. Next.js by itself loads lib/db only when a page needs it.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  await import("./lib/db");
}
