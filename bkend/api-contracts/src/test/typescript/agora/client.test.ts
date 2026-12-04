// The Agora's DataPallas client (lib/explore-data/rb-api.ts), the way its pages run it: each call goes to the Agora's
// own /api/dp proxy (app/api/dp/[...path]/route.ts), which sends it on to the started server. A changed path, body or
// answer on either side fails here.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { NextRequest } from 'next/server';

import { startedServer } from '../common/server.ts';

const SAMPLE_CONNECTION = 'rbt-sample-northwind-sqlite-4f2';
const PROXY = '/api/dp/';

/**
 * The server's own answer to a GET, asked directly with the installation's key. The started installation shows no
 * samples in its lists (a preference every test shares), so a list is checked against the server's own answer.
 */
async function theServersAnswer(path: string): Promise<unknown> {
  const { baseUrl, apiKey } = startedServer();
  const answer = await fetch(`${baseUrl}${path}`, { headers: { 'X-API-Key': apiKey } });
  assert.equal(answer.status, 200, `GET ${path} answered ${answer.status}`);
  return answer.json();
}

type ProxyHandler = (request: NextRequest, context: { params: Promise<{ path: string[] }> }) => Promise<Response>;

describe("The Agora's DataPallas client, through its /api/dp proxy, against the started server", () => {
  const pageFetch = globalThis.fetch;
  let client: typeof import('@/lib/explore-data/rb-api');
  let proxy: Record<string, ProxyHandler>;

  /** Sends a request the way a page's fetch of /api/dp reaches the proxy, signed in with the installation's key. */
  const throughTheProxy = async (url: string, init?: RequestInit) => {
    const { pathname, search } = new URL(url, 'http://agora.test');
    const headers = new Headers(init?.headers);
    headers.set('X-API-Key', startedServer().apiKey);
    const method = init?.method ?? 'GET';
    const handler = proxy[method];
    if (!handler) throw new Error(`The proxy does not route ${method}`);
    const path = pathname.slice(PROXY.length).split('/').map((segment) => decodeURIComponent(segment));
    return handler(new NextRequest(`http://agora.test${pathname}${search}`, { method, headers, body: init?.body }),
      { params: Promise.resolve({ path }) });
  };

  before(async () => {
    // given: the proxy reads where DataPallas is when it loads; a page's relative fetch of /api/dp reaches it
    process.env.DP_API_URL = `${startedServer().baseUrl}/api`;
    proxy = { ...await import('@/app/api/dp/[...path]/route') };
    client = await import('@/lib/explore-data/rb-api');
    globalThis.fetch = async (input, init) => String(input).startsWith(PROXY)
      ? throughTheProxy(String(input), init) : pageFetch(input, init);
  });

  after(() => {
    globalThis.fetch = pageFetch;
  });

  it('lists the database connections as the server answers them', async () => {
    // given
    const answered = await theServersAnswer('/api/connections?type=database');

    // when
    const connections = await client.fetchConnections();

    // then
    assert.deepEqual(connections, answered);
  });

  it("reads a connection's schema", async () => {
    // when
    const schema = await client.fetchSchema(SAMPLE_CONNECTION);

    // then
    assert.ok(Array.isArray(schema.tables));
    assert.ok(schema.tables.some((table) => table.tableName === 'Customers'),
      `No Customers table in ${JSON.stringify(schema.tables.map((table) => table.tableName))}`);
  });

  it('runs SQL on a connection and gets its rows', async () => {
    // when
    const result = await client.executeQuery(SAMPLE_CONNECTION,
      'SELECT CustomerID FROM Customers ORDER BY CustomerID LIMIT 3');

    // then
    assert.deepEqual(result.data, [{ CustomerID: 'ALFKI' }, { CustomerID: 'ANATR' }, { CustomerID: 'ANTON' }]);
    assert.equal(result.totalRows, 3);
  });

  it('answers a query that fails with an HTTP error, which the client throws with the reason', async () => {
    // when
    const failing = client.executeQuery(SAMPLE_CONNECTION, 'SELECT no_such_column FROM Customers');

    // then
    await assert.rejects(failing, /no_such_column/i);
  });

  it('lists the cubes as the server answers them', async () => {
    // given
    const answered = await theServersAnswer('/api/cubes');

    // when
    const cubes = await client.fetchCubes();

    // then
    assert.deepEqual(cubes, answered);
  });

  it('creates a canvas, changes it, reads it back and deletes it', async () => {
    // given
    const created = await client.createCanvas('Contracts canvas');

    // when
    await client.updateCanvas(created.id, { description: 'Made by the contracts' });
    const read = await client.fetchCanvas(created.id);
    await client.deleteCanvas(created.id);
    const left = await client.listCanvases();

    // then
    assert.equal(typeof created.id, 'string');
    assert.ok(typeof read === 'object' && read !== null && 'name' in read && 'description' in read);
    assert.deepEqual([read.name, read.description], ['Contracts canvas', 'Made by the contracts']);
    assert.ok(!left.some((canvas) => typeof canvas === 'object' && canvas !== null && 'id' in canvas
      && canvas.id === created.id), 'The deleted canvas is still listed');
  });

  it('refuses a request from another site and sends nothing on', async () => {
    // given
    const request = new NextRequest('http://agora.test/api/dp/connections', {
      headers: { origin: 'http://elsewhere.test', host: 'agora.test', 'X-API-Key': startedServer().apiKey },
    });

    // when
    const answer = await proxy.GET(request, { params: Promise.resolve({ path: ['connections'] }) });

    // then
    assert.equal(answer.status, 403);
  });
});
