import { appServerUrls } from "./client";

/** Letta Code's own readiness (`/readyz`, the same check as its compose healthcheck): true once the App Server takes clients. */
export async function lettaCodeReady(timeoutMs = 3000): Promise<boolean> {
  try {
    const r = await fetch(`${appServerUrls().http}/readyz`, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    return r.ok;
  } catch {
    return false;
  }
}
