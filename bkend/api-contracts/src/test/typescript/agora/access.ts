// Each route's access decision, as the Agora's real middleware (AGORA/middleware.ts) takes it: the middleware is run
// with a real NextRequest for the route, once for each kind of caller, and asks the started server who that caller is
// (its /api/auth/me), so the decision is the one the code and DataPallas take together, not one read from the source.
import { NextRequest } from 'next/server';

import { startedServer } from '../common/server.ts';
import { cookieHeader, type Role, signedIn } from '../security/people.ts';

/** The people the decision is asked for: everyone who can sign in. */
const PEOPLE: Role[] = ['ADMIN', 'REPORT_AUTHOR', 'JOB_OPERATOR', 'DASHBOARD_VIEWER'];

/**
 * The decisions, by who passes the middleware: the capability /api/auth/me answers that the middleware reads. `open`
 * passes everyone (the route checks its own key, if any).
 */
const DECISIONS: Record<string, string> = {
  'ADMIN': 'useAi',
  'ADMIN REPORT_AUTHOR': 'editReports',
  'ADMIN REPORT_AUTHOR DASHBOARD_VIEWER': 'editReports or dashboardsOnly',
};

/** The route's path with each dynamic segment filled in, as a request would name it. */
function requestPath(path: string): string {
  return path.replace(/\[(\.\.\.)?[^\]]+\]/g, 'x');
}

export interface Access {
  /** Asks the middleware about one route line (`METHOD /api/path`): `<decision> | <callers>`, the callers of an open
   * route left to the contract (a route that checks its own key says which caller holds it). */
  of(route: string): Promise<{ decision: string; callers: string | null }>;
}

/** Signs everyone in and loads the middleware, pointed at the started server. */
export async function middlewareAccess(): Promise<Access> {
  const { baseUrl, apiKey } = startedServer();
  process.env.DP_API_URL = `${baseUrl}/api`;
  const { middleware } = await import('@/middleware');
  const cookies = new Map<Role, string>();
  for (const role of PEOPLE) cookies.set(role, cookieHeader(await signedIn(role)));

  const passes = async (method: string, path: string, headers: Record<string, string>) => {
    const answer = await middleware(new NextRequest(`http://agora.test${requestPath(path)}`, { method, headers }));
    return answer.headers.get('x-middleware-next') === '1';
  };

  return {
    async of(route: string) {
      const [method, path] = route.split(' ');
      if (await passes(method, path, {})) return { decision: 'open', callers: null };
      const admitted: Role[] = [];
      for (const role of PEOPLE) {
        if (await passes(method, path, { cookie: cookies.get(role) ?? '' })) admitted.push(role);
      }
      const decision = DECISIONS[admitted.join(' ')] ?? `admits ${admitted.join(', ') || 'nobody'}`;
      const kiloCode = await passes(method, path, { authorization: `Bearer ${apiKey}` });
      return { decision, callers: kiloCode ? 'person, Kilo Code' : 'person' };
    },
  };
}

/** The route of a contract line, `METHOD /api/path`, without its access. */
export function routeOf(line: string): string {
  return line.split(' -> ')[0];
}

/**
 * The contract's lines as the middleware decides them: each route with the decision it takes and the callers that
 * pass, an open route keeping the callers the contract names (none named is a line the comparison shows).
 */
export async function decidedLines(access: Access, written: string[]): Promise<string[]> {
  const decided: string[] = [];
  for (const line of written) {
    const route = routeOf(line);
    const { decision, callers } = await access.of(route);
    const named = line.split(' | ')[1]?.trim() || '(no caller named)';
    decided.push(`${route} -> ${decision} | ${callers ?? named}`);
  }
  return decided;
}
