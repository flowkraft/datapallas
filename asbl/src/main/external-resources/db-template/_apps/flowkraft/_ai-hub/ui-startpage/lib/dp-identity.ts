import { NextRequest } from 'next/server';

/**
 * Who the caller is, asked of DataPallas with the caller's own cookie (the same `/auth/me` the middleware asks).
 * Server-side only. On the desktop the backend authenticates the local caller, who is the administrator.
 */
const DP_TARGET = () => process.env.DP_API_URL || 'http://localhost:9090/api';

/** The backend's capabilities for this caller, or null when DataPallas cannot say (unreachable, not 200, unreadable). */
export async function capabilitiesOf(request: NextRequest | Request): Promise<Record<string, boolean> | null> {
  try {
    const identity = await fetch(`${DP_TARGET()}/auth/me`, {
      headers: { cookie: request.headers.get('cookie') ?? '' },
      cache: 'no-store',
    });
    if (!identity.ok) return null;
    const body = (await identity.json()) as { authenticated?: boolean; capabilities?: Record<string, boolean> | null };
    if (body?.authenticated === false || !body?.capabilities || typeof body.capabilities !== 'object') return null;
    return body.capabilities;
  } catch {
    return null;
  }
}

/** An administrator: the backend's useAi, the flag the AI routes go by. Anything DataPallas cannot confirm is no. */
export async function isAdministrator(request: NextRequest | Request): Promise<boolean> {
  return (await capabilitiesOf(request))?.useAi === true;
}
