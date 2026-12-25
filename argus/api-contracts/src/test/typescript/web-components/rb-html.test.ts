// rb-html's requests, events, reload and refusal, and what the server answers it: on a dashboard published here, the way the Canvas
// publishes one. No shipped sample has a widget with HTML of its own.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { startedServer } from '../common/server.ts';
import { cookieHeader, signedIn } from '../security/people.ts';
import { describeDataWidget, rowsAgree } from './data-widget.ts';
import { embedTokenFor } from './widget-page.ts';

const REPORT = 'own-html-contract';
const DATA = `/api/reports/${REPORT}/data?componentId=html_1`;
const CONNECTION = 'rbt-sample-northwind-sqlite-4f2';

const HTML = `<p>\${params.country!'All'}</p>
<ul><#list rows as r><li>\${r.CompanyName}</li></#list></ul>
<script>document.title = "\${rows}";</script>`;

const canvas = {
  widgets: [{
    id: 'w-1', type: 'html', gridPosition: { x: 0, y: 0, w: 6, h: 4 }, displayConfig: { html: HTML },
    dataSource: { mode: 'sql', sql: 'SELECT CompanyName, Country\nFROM Customers\nWHERE Country = ${country}\nORDER BY CompanyName' },
  }],
  parametersConfig: { parameters: [{ id: 'country', type: 'string', label: 'Country' }] },
};

/** Asks the server as a person who may build dashboards. */
async function asAuthor(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
  const cookies = await signedIn('REPORT_AUTHOR');
  const answer = await fetch(`${startedServer().baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'Cookie': cookieHeader(cookies), 'X-XSRF-TOKEN': cookies['XSRF-TOKEN'] },
    ...body === undefined ? {} : { body: JSON.stringify(body) },
  });
  if (!answer.ok) throw new Error(`${method} ${path} answered ${answer.status}: ${await answer.text()}`);
  return answer.json();
}

async function publish(): Promise<void> {
  const { id } = await asAuthor('POST', '/api/canvases', { name: REPORT, connectionId: CONNECTION });
  await asAuthor('PUT', `/api/canvases/${id}`, { state: JSON.stringify(canvas) });
  const published = await asAuthor('POST', `/api/canvases/${id}/export`);
  assert.equal(published.reportId, REPORT, JSON.stringify(published));
}

describeDataWidget({
  test: 'web-components/rb-html.test.ts',
  tag: 'rb-html',
  reportId: REPORT,
  publish,
  componentId: 'html_1',
  requests: [`GET ${DATA}`],
  fetched: { event: 'dataFetched', agrees: rowsAgree(DATA) },
  reload: { how: (page, widget) => page.call(widget, 'reload', { country: 'Mexico' }), requests: [`GET ${DATA.replace('?', '?country=Mexico&')}`] },
  failed: 'fetchError',
});

describe('a widget with HTML of its own, published', () => {
  const asked = async (query: string, init: RequestInit = {}) => {
    const answer = await fetch(`${startedServer().baseUrl}${DATA}${query}`,
      { ...init, headers: { ...init.headers, 'X-Embed-Token': await embedTokenFor(REPORT) } });
    assert.equal(answer.status, 200);
    return await answer.json() as { data: { CompanyName: string; Country: string }[]; renderedHtml: string; params: unknown };
  };

  it('answers with the HTML it was published with, filled with its rows and the filters', async () => {
    // when
    const all = await asked('');
    const mexico = await asked('&country=Mexico');

    // then
    assert.ok(all.data.length > mexico.data.length && mexico.data.length > 0, `${all.data.length} and ${mexico.data.length} rows`);
    assert.ok(mexico.data.every((row) => row.Country === 'Mexico'));
    assert.deepEqual([...mexico.renderedHtml.matchAll(/<li>(.*?)<\/li>/g)].map((one) => one[1]),
      mexico.data.map((row) => row.CompanyName.replaceAll('&', '&amp;').replaceAll("'", '&#39;')));
    assert.match(mexico.renderedHtml, /<p>Mexico<\/p>/);
    assert.match(all.renderedHtml, /<p>All<\/p>/);
    assert.match(all.renderedHtml, /document\.title = "\$\{rows\}";/, 'a script stays as it is, and finds the rows in the frame');
    assert.deepEqual([all.params, mexico.params], [{ country: null }, { country: 'Mexico' }]);
  });

  it('takes no HTML from who looks at it', async () => {
    // when
    const other = encodeURIComponent('<b>${rows?size}</b>');
    const answered = await asked(`&country=Mexico&html=${other}&renderedHtml=${other}`);

    // then
    assert.equal(answered.renderedHtml, (await asked('&country=Mexico')).renderedHtml);
  });

  it('lets nobody else have HTML filled', async () => {
    // when
    const answer = await fetch(`${startedServer().baseUrl}/api/queries/render-html`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Embed-Token': await embedTokenFor(REPORT) },
      body: JSON.stringify({ connectionId: CONNECTION, html: '${rows?size}', data: [], params: {} }),
    });

    // then
    assert.ok([401, 403].includes(answer.status), `answered ${answer.status}`);
  });
});
