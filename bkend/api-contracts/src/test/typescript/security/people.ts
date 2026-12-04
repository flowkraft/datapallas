// People signed in to the started server the way a browser signs in: who-am-I hands out the XSRF-TOKEN cookie, the
// sign-in form posts it back with the name and password, and the answer sets the session cookie. Each person is
// made once per run by the installation's own key, as an administrator makes people in the Users screen.
import { startedServer } from '../common/server.ts';

/** The roles somebody signs in as. */
export type Role = 'ADMIN' | 'REPORT_AUTHOR' | 'JOB_OPERATOR' | 'DASHBOARD_VIEWER';

/** A dummy password for the test people of the temporary installation (gone with it). */
const PASSWORD = 'contract-tests-password-1';

/** The cookies an answer sets, as `name=value` pairs. */
function setCookies(answer: Response): Record<string, string> {
  const pairs: Record<string, string> = {};
  for (const line of answer.headers.getSetCookie()) {
    const [pair] = line.split(';');
    const equals = pair.indexOf('=');
    if (equals > 0) pairs[pair.slice(0, equals).trim()] = pair.slice(equals + 1).trim();
  }
  return pairs;
}

/** The `Cookie` header that sends these cookies back. */
export function cookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies).map(([name, value]) => `${name}=${value}`).join('; ');
}

/** A person with this role, made if the run has not made them yet. */
async function personWith(role: Role): Promise<string> {
  const { baseUrl, apiKey } = startedServer();
  const username = `contract-${role.toLowerCase().replace(/_/g, '-')}`;
  const made = await fetch(`${baseUrl}/api/iam/users`, {
    method: 'POST',
    headers: { 'X-API-Key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD, role }),
  });
  if (!made.ok && made.status !== 409) throw new Error(`Making ${username} answered ${made.status}`);
  return username;
}

/** The cookies of a fresh session of a person with this role: the session cookie and the XSRF-TOKEN cookie. */
export async function signedIn(role: Role): Promise<Record<string, string>> {
  const { baseUrl } = startedServer();
  const username = await personWith(role);
  const first = setCookies(await fetch(`${baseUrl}/api/auth/me`));
  const xsrf = first['XSRF-TOKEN'];
  if (!xsrf) throw new Error('GET /api/auth/me set no XSRF-TOKEN cookie');
  const answer = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader(first), 'X-XSRF-TOKEN': xsrf },
    body: JSON.stringify({ username, password: PASSWORD }),
  });
  if (!answer.ok) throw new Error(`${username} could not sign in: ${answer.status}`);
  return { ...first, ...setCookies(answer) };
}
