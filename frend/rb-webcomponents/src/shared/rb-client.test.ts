// Run with:
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/rb-client.test.ts

import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { forgetConfigs, rbClient, RbRequestError, rowsOf } from './rb-client.ts';

interface Asked {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

const realFetch = globalThis.fetch;
let asked: Asked[] = [];
let answers: { status: number; body: unknown }[] = [];

/** A server that notes every request and answers the next answer queued (200 `{}` when none is). */
function stubbedServer(): void {
  asked = [];
  answers = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    asked.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers: { ...(init?.headers as Record<string, string> | undefined) },
      body: typeof init?.body === 'string' ? init.body : undefined,
    });
    const { status, body } = answers.shift() ?? { status: 200, body: {} };
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
}

beforeEach(() => {
  stubbedServer();
  forgetConfigs();
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("a widget asks at the address its api-base-url names, with its page's credential", () => {
  test('the address keeps its own path, and a trailing slash adds no empty segment', async () => {
    // given
    const client = rbClient('https://portal.example/datapallas/api/', 'tok-1');

    // when
    await client.data('sales summary', new URLSearchParams({ componentId: 'kpi' }));

    // then
    assert.equal(asked[0].url, 'https://portal.example/datapallas/api/reports/sales%20summary/data?componentId=kpi');
  });

  test('every request of a page with an embed token carries it, writes included', async () => {
    // given
    const client = rbClient('/api', 'tok-1');

    // when
    await client.data('r');
    await client.pivot('r', { rows: ['a'] });

    // then
    assert.deepEqual(asked.map((one) => [one.method, one.headers['X-Embed-Token']]), [['GET', 'tok-1'], ['POST', 'tok-1']]);
    assert.equal(asked[1].headers['Content-Type'], 'application/json');
    assert.equal(asked[1].body, JSON.stringify({ rows: ['a'] }));
  });

  test('a page without one asks on the session: no token header, and a read sends no CSRF token', async () => {
    // given
    const client = rbClient('/api');

    // when
    await client.data('r');

    // then
    assert.deepEqual(asked[0].headers, {});
    assert.deepEqual(client.headers('GET'), {});
  });

  test('a table paging through the server itself is given the same URL and headers', () => {
    // given
    const client = rbClient('/api', 'tok-1');

    // when
    const url = client.dataUrl('r');
    const headers = client.headers();

    // then
    assert.equal(url, '/api/reports/r/data');
    assert.deepEqual(headers, { 'X-Embed-Token': 'tok-1' });
  });
});

describe("a report's config is asked once per page", () => {
  test('ten widgets of one report send one request', async () => {
    // given
    answers.push({ status: 200, body: { reportId: 'r' } });

    // when
    const configs = await Promise.all(Array.from({ length: 10 }, () => rbClient('/api', 'tok-1').config('r')));

    // then
    assert.equal(asked.length, 1);
    assert.ok(configs.every((config) => (config as { reportId: string }).reportId === 'r'));
  });

  test('a refused config is asked again by the next widget, and a forgotten one too', async () => {
    // given
    answers.push({ status: 500, body: {} });
    await assert.rejects(rbClient('/api').config('r'));

    // when
    await rbClient('/api').config('r');
    forgetConfigs();
    await rbClient('/api').config('r');

    // then
    assert.equal(asked.length, 3);
  });

  test('another credential is another config: a token unlocks its own report only', async () => {
    // when
    await rbClient('/api', 'tok-1').config('r');
    await rbClient('/api', 'tok-2').config('r');

    // then
    assert.deepEqual(asked.map((one) => one.headers['X-Embed-Token']), ['tok-1', 'tok-2']);
  });
});

describe('a refusal is one error, with what the reader is told and the HTTP status', () => {
  test("the server's own sentence with its status, and the status as code", async () => {
    // given
    answers.push({ status: 403, body: { error: 'This report is not yours.' } });

    // when
    const failed = await rbClient('/api').data('r').catch((error: unknown) => error);

    // then
    assert.ok(failed instanceof RbRequestError);
    assert.equal(failed.message, 'This report is not yours. (403)');
    assert.equal(failed.code, 403);
  });

  test("the request's own words when the server gives no reason, its status said once", async () => {
    // given
    answers.push({ status: 502, body: null });

    // when
    const failed = await rbClient('/api').reportCube('r', 'c').meta('This live cube could not be read')
      .catch((error: unknown) => error);

    // then
    assert.ok(failed instanceof RbRequestError);
    assert.equal(failed.message, 'This live cube could not be read (502).');
  });

  test('run-sql answering a refused query with HTTP 200 and { error } is a refusal too', async () => {
    // given
    answers.push({ status: 200, body: { error: 'ORA-00942: table or view does not exist' } });

    // when
    const failed = await rbClient('/api').runSql({ connectionId: 'c', sql: 'select 1' }).catch((error: unknown) => error);

    // then
    assert.ok(failed instanceof RbRequestError);
    assert.equal(failed.message, 'ORA-00942: table or view does not exist');
  });
});

describe('a cube is asked where its asker may ask', () => {
  test("a dashboard's live cube under its report, the author's own under /cubes", async () => {
    // given
    const client = rbClient('/api', 'tok-1');

    // when
    await client.reportCube('dash', 'sales').query({ measures: ['m'] });
    await client.reportCube('dash', 'sales').forgetMyView();
    await client.authorCube('orders').drill({ measure: 'm' });

    // then
    assert.deepEqual(asked.map((one) => `${one.method} ${one.url}`), [
      'POST /api/reports/dash/cube/sales/query',
      'DELETE /api/reports/dash/cube/sales/my-view',
      'POST /api/cubes/orders/drill',
    ]);
  });
});

describe('the rows of a data answer', () => {
  test('an array as it is, { data } unwrapped, anything else no rows', () => {
    assert.deepEqual(rowsOf([{ a: 1 }]), [{ a: 1 }]);
    assert.deepEqual(rowsOf({ data: [{ a: 2 }], totalRows: 1 }), [{ a: 2 }]);
    assert.deepEqual(rowsOf({ error: 'x' }), []);
    assert.deepEqual(rowsOf(null), []);
  });
});
