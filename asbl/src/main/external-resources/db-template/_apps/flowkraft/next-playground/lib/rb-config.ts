// DataPallas API configuration.
//
// TWO CREDENTIALS, AND THE DIFFERENCE MATTERS
//
//   DATAPALLAS_TOKEN — this application's own long-lived credential, a DataPallas machine token
//                 that can only mint embed tokens (role EMBED_ISSUER). An administrator issues it
//                 once (.env.example shows how). Server-side only: note there is no NEXT_PUBLIC_ prefix, because
//                 Next inlines any NEXT_PUBLIC_ value straight into the browser bundle, where every
//                 visitor can read it.
//
//   embed token — short-lived (one hour), scoped to a single report, minted per page render by
//                 mintEmbedToken() below. This is the only credential that may appear in HTML.
//
// The visitor authenticates with nothing and never sees a login: this app signs on their behalf.
// That is the point of signed embedding, and why these demo portals stay friction-free even when
// DataPallas Server has authentication switched on.

// Server-side only. Never import this into a client component.
const DATAPALLAS_TOKEN = process.env.DATAPALLAS_TOKEN?.trim() ?? ""
// Send the header only when there is a token.
const TOKEN_HEADER: Record<string, string> = DATAPALLAS_TOKEN ? { "X-API-Key": DATAPALLAS_TOKEN } : {}

export const rbConfig = {
  // Where the browser asks for DataPallas data: this app's own address, whatever that is.
  // app/api/dp passes the calls on (lib/pass-on.ts).
  apiBaseUrl: "/api/dp",
}

// The DataPallas address that last answered, so later calls go straight to it.
let answeringServer: string | undefined

/**
 * Where this app's server finds DataPallas, most likely first: by container name when DataPallas runs in Docker on
 * the shared `datapallas` network, otherwise the host through host.docker.internal (docker-compose maps it), or
 * localhost when this app runs outside Docker (`npm run dev`). RB_SERVER_API_BASE_URL
 * (e.g. http://reports.acme.com:9090/api) wins when set.
 */
function serverCandidates(): string[] {
  const candidates = [
    answeringServer,
    process.env.RB_SERVER_API_BASE_URL?.replace(/\/api\/?$/, ""),
    "http://datapallas-server:9090",
    "http://host.docker.internal:9090",
    "http://localhost:9090",
  ].filter((url): url is string => !!url)
  return Array.from(new Set(candidates))
}

/** fetch() of `path` (/api/...) from the first DataPallas address that answers; throws only when none does. */
export async function fetchFromDataPallas(path: string, init: RequestInit): Promise<Response> {
  let unreachable: unknown
  for (const server of serverCandidates()) {
    try {
      const response = await fetch(`${server}${path}`, init)
      answeringServer = server
      return response
    } catch (error) {
      // Nothing listening at this address (or it does not resolve): try the next one.
      unreachable = error
    }
  }
  throw unreachable ?? new Error("No DataPallas address answered")
}

/**
 * Mint a token that lets the embedded components on this page read ONE report.
 *
 * Call from a Server Component or Route Handler — never from the browser, since it uses this app's token.
 *
 * Returns "" when DataPallas is unreachable or does not require a token (DataPallas Desktop), so a
 * page still renders instead of failing: the components then simply send no token.
 */
export async function mintEmbedToken(reportId: string): Promise<string> {
  if (!reportId) return ""

  const cached = tokenCache.get(reportId)
  if (cached && cached.expiresAtMs > Date.now()) return cached.token

  try {
    const response = await fetchFromDataPallas("/api/embed/token", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...TOKEN_HEADER },
      body: JSON.stringify({ reportId }),
      cache: "no-store",
    })

    if (!response.ok) {
      console.warn(
        `[rb-config] Could not mint an embed token for '${reportId}': HTTP ${response.status}` +
          (DATAPALLAS_TOKEN ? "" : " (no DATAPALLAS_TOKEN set)"),
      )
      return ""
    }

    const body = (await response.json()) as { token?: string; expiresInSeconds?: number }
    if (!body.token) return ""

    // Re-mint a few minutes early so a visitor never receives a token that is about to expire.
    const ttlSeconds = body.expiresInSeconds ?? 3600
    tokenCache.set(reportId, {
      token: body.token,
      expiresAtMs: Date.now() + Math.max(ttlSeconds - 300, 60) * 1000,
    })

    return body.token
  } catch {
    return ""
  }
}

const tokenCache = new Map<string, { token: string; expiresAtMs: number }>()

/**
 * Server-to-server call to the DataPallas API, authenticated with this application's token. That
 * token only mints embed tokens: a call to anything else needs a token issued with the role it needs.
 *
 * Server-side only — it carries this application's credential. Anything the browser needs should go
 * through an embed token or a Route Handler in this app.
 */
export async function rbFetch(endpoint: string, options?: RequestInit) {
  const headers = {
    "Content-Type": "application/json",
    ...TOKEN_HEADER,
    ...options?.headers,
  }

  const response = await fetchFromDataPallas(`/api${endpoint}`, {
    ...options,
    headers,
  })

  if (!response.ok) {
    throw new Error(`DataPallas API error: ${response.statusText}`)
  }

  return response.json()
}
