import type { NextRequest } from 'next/server';

/**
 * The DataPallas web components (`rb-webcomponents.umd.js` and the files beside it), served from this app's own address.
 *
 * Every canvas widget draws with them. The browser used to fetch them straight from the DataPallas server,
 * `http://localhost:9090/rb-webcomponents/…`, which appUrl() rewrites only when this app's address carries its port
 * (8440). Opened at any other address (a reverse proxy's `https://hub.acme.com`, a dev address) the browser asked its
 * own machine's port 9090, and the widgets waited for the components forever ("Loading components..."). Relayed here,
 * the components come from wherever the page came from.
 *
 * Read-only and public, as on the server: nothing of the caller's is forwarded but a cache validator.
 */

/** The DataPallas server's origin, from the same setting the API relay (app/api/dp) uses. */
const DP_ORIGIN = (process.env.DP_API_URL || 'http://localhost:9090/api').replace(/\/api\/?$/, '');

const PASSED_HEADERS = ['content-type', 'cache-control', 'etag', 'last-modified'];

type RouteContext = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  const conditional = request.headers.get('if-none-match');
  try {
    const upstream = await fetch(`${DP_ORIGIN}/rb-webcomponents/${path.map(encodeURIComponent).join('/')}`, {
      headers: conditional ? { 'if-none-match': conditional } : undefined,
    });
    const headers = new Headers();
    for (const name of PASSED_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response('The DataPallas server did not answer', { status: 502 });
  }
}
