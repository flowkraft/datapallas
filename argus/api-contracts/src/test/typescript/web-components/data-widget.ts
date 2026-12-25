// The checks every data widget gets, on a shipped sample report the started server runs: the requests it sends (the
// embed token on each), the event that says what it got (against the server's own answer to the same request), how a
// host page makes it ask again, and what it says when the server refuses. A gap of today's widget is listed in
// common/known-departures.json under the widget's test file, with its reason; a listed gap that is gone fails too.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startedServer } from '../common/server.ts';
import { embedTokenFor, type SentRequest, WidgetPage } from './widget-page.ts';

const departuresFile = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'contracts', 'common',
  'known-departures.json');

/** A report no token is minted for: the server refuses it. */
const REFUSED_REPORT = 'no-such-report';

export interface DataWidget {
  /** The test file, as common/known-departures.json keys its gaps. */
  test: string;
  tag: string;
  /** A shipped frend-only sample report, and the component of it the widget shows. */
  reportId: string;
  /** Puts it on the started server, when it is no shipped one. */
  publish?: () => Promise<void>;
  componentId?: string;
  attributes?: Record<string, string>;
  /** The requests to the server it sends on its own, as `METHOD /path`. */
  requests: string[];
  /** The event that says what it got, and a check of its detail against the server's own answer. */
  fetched?: { event: string; agrees: (detail: unknown, embedToken: string) => Promise<void> };
  /** How a host page makes it ask again, and the requests that follow. */
  reload?: { how: (page: WidgetPage, widget: object) => Promise<unknown>; requests: string[] };
  /** The event that says the server refused, with the status in its message. */
  failed?: string;
}

/** The gaps listed for a widget's check: the items of its test that start with `<tag> <check>:`. */
function listedGaps(widget: DataWidget, check: string): string[] {
  const all: Record<string, Record<string, string>> = JSON.parse(readFileSync(departuresFile, 'utf8'));
  return Object.keys(all[widget.test] ?? {}).filter((item) => item.startsWith(`${widget.tag} ${check}:`)).sort();
}

function assertGaps(widget: DataWidget, check: string, found: string[], whatToDo: string, seen = ''): void {
  assert.deepEqual(
    found.map((gap) => `${widget.tag} ${check}: ${gap}`).sort(),
    listedGaps(widget, check),
    `${widget.tag} departs from its contract (- listed in contracts/common/known-departures.json, + found). ${whatToDo}`
      + (seen && ` It sent: ${seen}`),
  );
}

const asked = (request: SentRequest) => `${request.method} ${request.path}`;

const sentList = (requests: SentRequest[], embedToken: string) => requests
  .map((request) => `${asked(request)} (${request.status}${request.headers['x-embed-token'] === embedToken ? ', token' : ''})`)
  .join('; ');

/** Only the requests to the server's API: a map's shapes come from the page's own origin. */
const toTheApi = (requests: SentRequest[]) => requests.filter((request) => request.path.startsWith('/api/'));

/** The differences between the requests sent and the ones it should send, each with the token, each answered. */
function requestGaps(sent: SentRequest[], wanted: string[], embedToken: string): string[] {
  const gaps: string[] = [];
  const unmatched = [...sent];
  for (const request of wanted) {
    const at = unmatched.findIndex((one) => asked(one) === request);
    if (at < 0) gaps.push(`no ${request}`);
    else unmatched.splice(at, 1);
  }
  for (const extra of unmatched) gaps.push(`${asked(extra)} once more`);
  for (const request of sent) {
    if (request.headers['x-embed-token'] !== embedToken) gaps.push(`${asked(request)} without the embed token`);
    if (request.status !== 200) gaps.push(`${asked(request)} answered ${request.status}`);
  }
  return [...new Set(gaps)];
}

function attributesOf(widget: DataWidget, reportId: string, embedToken: string): Record<string, string> {
  return {
    'api-base-url': `${startedServer().baseUrl}/api`,
    'report-id': reportId,
    'embed-token': embedToken,
    ...widget.componentId ? { 'component-id': widget.componentId } : {},
    ...widget.attributes,
  };
}

const events = (widget: DataWidget) => [widget.fetched?.event, widget.failed].filter((name) => name !== undefined);

export function describeDataWidget(widget: DataWidget): void {
  describe(`${widget.tag} on the ${widget.publish ? 'dashboard' : 'shipped sample'} ${widget.reportId}, against the started server`, () => {
    let embedToken = '';
    const pages: WidgetPage[] = [];
    const page = () => {
      const opened = new WidgetPage();
      pages.push(opened);
      return opened;
    };

    before(async () => {
      await widget.publish?.();
      embedToken = await embedTokenFor(widget.reportId);
    });

    after(async () => {
      for (const opened of pages) await opened.close();
    });

    it('asks for its report with the embed token and says what it got, as the server answered it', async () => {
      // given
      const shown = page();

      // when
      shown.put(widget.tag, attributesOf(widget, widget.reportId, embedToken), events(widget));
      const fetched = widget.fetched && await shown.event(widget.fetched.event);
      await shown.settled();

      // then
      assertGaps(widget, 'asks', requestGaps(toTheApi(shown.requests), widget.requests, embedToken),
        'A changed request: update the widget, the server and this test in the same commit. '
        + 'AI agents: stop here and show the owner this message; '
        + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).',
        sentList(toTheApi(shown.requests), embedToken));
      if (fetched && widget.fetched) await widget.fetched.agrees(fetched.detail, embedToken);
      assertGaps(widget, 'tells', widget.fetched ? [] : ['no event says what it got'],
        'An event a host page listens to: renaming or dropping it breaks their pages.');
    });

    it('asks again when a host page reloads it', async () => {
      // given
      const shown = page();
      const element = shown.put(widget.tag, attributesOf(widget, widget.reportId, embedToken), events(widget));
      if (widget.fetched) await shown.event(widget.fetched.event);
      await shown.settled();
      const sentBefore = shown.requests.length;

      // when
      if (widget.reload) await widget.reload.how(shown, element);
      await shown.settled();

      // then
      const again = toTheApi(shown.requests.slice(sentBefore));
      const gaps = widget.reload ? requestGaps(again, widget.reload.requests, embedToken) : ['no way to reload it'];
      assertGaps(widget, 'reloads', gaps, 'How a host page reloads a widget is part of its API.');
    });

    it('says so when the server refuses it', async () => {
      // given
      const shown = page();

      // when
      shown.put(widget.tag, attributesOf(widget, REFUSED_REPORT, embedToken), events(widget));
      const failed = widget.failed && await shown.event(widget.failed);
      await shown.settled();

      // then
      const refused = toTheApi(shown.requests);
      assert.ok(refused.length > 0 && refused.every((request) => request.status === 401),
        `The server refuses a token minted for another report: ${JSON.stringify(refused)}`);
      const message = failed && typeof failed.detail === 'object' && failed.detail !== null && 'message' in failed.detail
        ? String(failed.detail.message) : '';
      assertGaps(widget, 'fails', !widget.failed ? ['no event says the server refused'] : message.includes('401') ? []
        : [`the ${widget.failed} message does not give the status: ${message}`],
      'What a widget says on a refusal is what a host page shows its reader.');
    });
  });
}

/** A detail's rows (its `data`) are the rows the server answers to the same data request. */
export function rowsAgree(dataPath: string): (detail: unknown, embedToken: string) => Promise<void> {
  return async (detail, embedToken) => {
    const answered = await fetch(`${startedServer().baseUrl}${dataPath}`, { headers: { 'X-Embed-Token': embedToken } });
    const body: unknown = await answered.json();
    const rows = Array.isArray(body) ? body : typeof body === 'object' && body !== null && 'data' in body ? body.data : [];
    const given = typeof detail === 'object' && detail !== null && 'data' in detail ? detail.data : undefined;
    assert.deepEqual(given, rows, `The rows it says it got are not the server's answer to GET ${dataPath}`);
  };
}

/** A detail's config is the server's answer to the config request. */
export function configAgrees(reportId: string): (detail: unknown, embedToken: string) => Promise<void> {
  return async (detail, embedToken) => {
    const path = `/api/reports/${reportId}/config`;
    const answered = await fetch(`${startedServer().baseUrl}${path}`, { headers: { 'X-Embed-Token': embedToken } });
    const given = typeof detail === 'object' && detail !== null && 'config' in detail ? detail.config : undefined;
    assert.deepEqual(given, await answered.json(), `The config it says it got is not the server's answer to GET ${path}`);
  };
}
