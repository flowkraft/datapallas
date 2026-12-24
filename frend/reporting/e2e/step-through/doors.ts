// The tests talk to http://localhost:9090 (DataPallas) and http://localhost:8440 (the Agora). On a development server
// these run in other containers, behind other names. A "door" listens on the address the tests know and hands
// everything on, so the test code runs as it is written.
import * as http from 'http';
import * as net from 'net';

/** The headers of an answer, with its cookies made valid for localhost (the dev server gives them its own domain). */
function cookiesForLocalhost(headers: http.IncomingHttpHeaders): http.OutgoingHttpHeaders {
  const cookies = headers['set-cookie'];
  if (!cookies) return headers;
  return { ...headers, 'set-cookie': cookies.map((c) => c.replace(/;\s*(domain=[^;]*|secure)(?=;|$)/gi, '')) };
}

/**
 * `target`: the address behind the door, or which one for an address asked for.
 * `signedIn` gives the headers of a signed-in caller. They are added to the calls the TEST makes itself (Node's
 * fetch, which carries no cookie): in an e2e run those present the installation's own key, which stays where it is.
 */
export function openDoor(port: number, target: string | ((url: string) => string), signedIn?: () => Promise<Record<string, string>>): void {
  const behind = (url = '/'): URL => new URL(typeof target === 'string' ? target : target(url));
  const server = http.createServer(async (req, res) => {
    const to = behind(req.url);
    const headers: http.OutgoingHttpHeaders = { ...req.headers };
    try {
      if (signedIn && !req.headers.cookie && !req.headers['x-api-key'] && req.headers['user-agent'] === 'node') {
        Object.assign(headers, await signedIn());
      }
    } catch (e) {
      res.writeHead(502).end(`step-through: signing in failed: ${(e as Error).message}`);
      return;
    }
    const onward = http.request(
      { host: to.hostname, port: to.port, method: req.method, path: req.url, headers },
      (answer) => {
        const answered = cookiesForLocalhost(answer.headers);
        // "go to the sign-in page", said with the address behind the door: the browser stays at the door
        if (answer.headers.location?.startsWith(to.origin)) answered.location = answer.headers.location.slice(to.origin.length) || '/';
        res.writeHead(answer.statusCode ?? 502, answered);
        answer.pipe(res);
      },
    );
    onward.on('error', (e) => {
      if (!res.headersSent) res.writeHead(502);
      res.end(`step-through: ${to.origin} does not answer: ${e.message}`);
    });
    res.on('close', () => onward.destroy());
    req.pipe(onward);
  });
  server.on('upgrade', (req, socket, head) => {
    const to = behind(req.url);
    // the line on which a dev server says "load the page again": not in the middle of a test
    if (/^vite/.test(req.headers['sec-websocket-protocol'] ?? '')) return void socket.destroy();
    const onward = net.connect(Number(to.port), to.hostname, () => {
      const lines = [`${req.method} ${req.url} HTTP/1.1`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      onward.write(`${lines.join('\r\n')}\r\n\r\n`);
      onward.write(head);
      socket.pipe(onward).pipe(socket);
    });
    onward.on('error', () => socket.destroy());
    socket.on('error', () => onward.destroy());
  });
  server.listen(port, '127.0.0.1');
}

/** One signed-in caller, with the account the sign-in page itself offers on a fresh installation. */
export class Caller {
  private cookies = new Map<string, string>();

  constructor(private readonly base: string) {}

  async call(path: string, init: RequestInit = {}): Promise<Response> {
    const answer = await fetch(`${this.base}${path}`, { ...init, headers: { ...(init.headers as object), ...this.headers() } });
    for (const line of answer.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const at = pair.indexOf('=');
      if (pair.slice(at + 1)) this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
      else this.cookies.delete(pair.slice(0, at));
    }
    return answer;
  }

  private headers(): Record<string, string> {
    if (!this.cookies.size) return {};
    const xsrf = this.cookies.get('XSRF-TOKEN');
    return {
      cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
      ...(xsrf ? { 'X-XSRF-TOKEN': decodeURIComponent(xsrf) } : {}),
    };
  }

  async signedIn(): Promise<Record<string, string>> {
    const me = await this.call('/api/auth/me');
    if (!me.ok) throw new Error(`${this.base} answered ${me.status}`);
    if (!(await me.json()).authenticated) {
      const login = await this.call('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'burst', password: 'burst' }),
      });
      if (!login.ok) throw new Error(`signing in at ${this.base} answered ${login.status}`);
    }
    return this.headers();
  }
}
