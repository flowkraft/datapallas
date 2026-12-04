// The credentials the Agora and the web components send or forward, as security/sign-in.txt says: the Agora's real
// middleware and proxy (AGORA/middleware.ts, AGORA/app/api/dp/[...path]/route.ts) and the web components' real client
// (frend/rb-webcomponents/src/shared/rb-client.ts), each asking the started server, with every request they send
// recorded on its way out.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { NextRequest } from 'next/server';

import { rbClient } from '../../../../../../frend/rb-webcomponents/src/shared/rb-client.ts';
import { startedServer } from '../common/server.ts';
import { embedTokenFor } from '../web-components/widget-page.ts';
import { signInLine } from './sign-in-lines.ts';

/** A shipped sample report the started server has. */
const REPORT = 'dashboard-cfo';

/** The headers of a request, by lower-case name; the transport's own (content-length and the like) left out. */
function headersOf(init: RequestInit | undefined, input: RequestInfo | URL): Record<string, string> {
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
  const sent: Record<string, string> = {};
  headers.forEach((value, name) => { sent[name] = value; });
  return sent;
}

describe('how the Agora and the web components sign their callers in, against security/sign-in.txt', () => {
  const realFetch = globalThis.fetch;
  /** Every request sent while a test runs, to the started server and on to it. */
  let sent: { url: string; headers: Record<string, string> }[] = [];
  let middleware: typeof import('@/middleware').middleware;
  let proxy: typeof import('@/app/api/dp/[...path]/route');

  before(async () => {
    // given: the Agora pointed at the started server, every request it and the client send recorded and sent on
    process.env.DP_API_URL = `${startedServer().baseUrl}/api`;
    globalThis.fetch = async (input, init) => {
      sent.push({ url: String(input instanceof Request ? input.url : input), headers: headersOf(init, input) });
      return realFetch(input, init);
    };
    ({ middleware } = await import('@/middleware'));
    proxy = await import('@/app/api/dp/[...path]/route');
  });

  after(() => {
    globalThis.fetch = realFetch;
  });

  it("the Agora's middleware asks DataPallas who is asking with the browser's cookie and nothing else", async () => {
    // given
    signInLine('agora', 'person', 'the DataPallas session cookie');
    sent = [];

    // when
    await middleware(new NextRequest('http://agora.test/api/config', {
      headers: { cookie: 'JSESSIONID=someone', authorization: 'Bearer a-key', 'x-api-key': 'a-key' },
    }));

    // then
    assert.deepEqual(sent.map((request) => [request.url, request.headers]),
      [[`${startedServer().baseUrl}/api/auth/me`, { cookie: 'JSESSIONID=someone' }]]);
  });

  it("on the agents' OpenAI door the middleware asks with Kilo Code's bearer as X-API-Key", async () => {
    // given
    signInLine('agora', 'Kilo Code', 'the installation key as Authorization: Bearer');
    sent = [];

    // when
    await middleware(new NextRequest('http://agora.test/api/openai/kilo/v1/models', {
      headers: { authorization: 'Bearer a-key' },
    }));

    // then
    assert.deepEqual(sent.map((request) => request.headers), [{ cookie: '', 'x-api-key': 'a-key' }]);
  });

  it("the Agora's proxy forwards the person's cookie and XSRF token, and adds no credential of its own", async () => {
    // given
    signInLine('rest', 'person', 'session cookie');
    sent = [];

    // when
    await proxy.POST(new NextRequest('http://agora.test/api/dp/auth/logout', {
      method: 'POST', headers: { cookie: 'JSESSIONID=someone; XSRF-TOKEN=the-token' },
    }), { params: Promise.resolve({ path: ['auth', 'logout'] }) });

    // then
    assert.equal(sent.length, 1);
    const forwarded = sent[0].headers;
    assert.equal(forwarded.cookie, 'JSESSIONID=someone; XSRF-TOKEN=the-token');
    assert.equal(forwarded['x-xsrf-token'], 'the-token');
    assert.equal(forwarded['x-api-key'], undefined);
    assert.equal(forwarded['x-embed-token'], undefined);
  });

  it("a web component sends its page's embed token, and only it, and the server answers it (started-server)", async () => {
    // given
    signInLine('web-components', 'page visitor', 'X-Embed-Token');
    const token = await embedTokenFor(REPORT);
    sent = [];

    // when
    const config = await rbClient(`${startedServer().baseUrl}/api`, token).config(REPORT);

    // then
    assert.deepEqual(sent.map((request) => request.headers), [{ 'x-embed-token': token }]);
    assert.ok(config, `the server answered no config of ${REPORT} to its embed token`);
  });

  it('a web component with no embed token rides on the session: a write carries the XSRF token, a read nothing', async () => {
    // given
    signInLine('web-components', 'person', "the page's session cookie");
    Reflect.set(globalThis, 'document', { cookie: 'XSRF-TOKEN=the-token' });
    const client = rbClient(`${startedServer().baseUrl}/api`);
    sent = [];

    // when
    await client.config(REPORT).catch(() => undefined);
    await client.parameterOptions(REPORT, {}).catch(() => undefined);

    // then
    Reflect.deleteProperty(globalThis, 'document');
    assert.deepEqual(sent.map((request) => request.headers), [{},
      { 'content-type': 'application/json', 'x-xsrf-token': 'the-token' }]);
  });
});
