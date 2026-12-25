// rb-pivot-table's requests, events, reload and refusal, on a shipped sample report the started server runs.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { describeDataWidget, rowsAgree } from './data-widget.ts';
import { WidgetPage } from './widget-page.ts';

describeDataWidget({
  test: 'web-components/rb-pivot-table.test.ts',
  tag: 'rb-pivot-table',
  reportId: 'piv-examples',
  componentId: 'salesByRegionSum',
  requests: [
    'GET /api/reports/piv-examples/config',
    'GET /api/reports/piv-examples/data?componentId=salesByRegionSum',
  ],
  fetched: { event: 'dataFetched', agrees: rowsAgree('/api/reports/piv-examples/data?componentId=salesByRegionSum') },
  reload: { how: (page, widget) => page.call(widget, 'reload'), requests: ['GET /api/reports/piv-examples/data?componentId=salesByRegionSum'] },
  failed: 'fetchError',
});

describe('a pivot whose properties a page sets one after the other', () => {
  const orders = [{ channel: 'web', status: 'paid', amount: 5 }, { channel: 'store', status: 'open', amount: 7 }];

  it('is drawn once for all of them: a large one takes its time', async () => {
    // given
    const page = new WidgetPage();
    const pivot = page.put('rb-pivot-table', {}, []);
    await page.until('the pivot to stand on the page', () => Reflect.get(pivot, 'shadowRoot')?.querySelector('.pvtOutput') != null);
    Object.assign(pivot, { fieldList: false });
    await page.settled();

    // when
    const times = await page.timesFilled(pivot, '.pvtOutput', () => {
      Object.assign(pivot, { data: orders, rows: ['channel'], cols: ['status'], values: ['amount'], columnTitles: { amount: 'Sales' }, rowOrder: 'value_z_to_a' });
    });
    const shown = String(Reflect.get(pivot, 'shadowRoot')?.querySelector('.pvtOutput')?.textContent);
    await page.close();

    // then
    assert.equal(times, 1);
    for (const said of ['Sales', 'Store', 'Web', 'Paid', '12']) assert.ok(shown.includes(said), `${said} in ${shown}`);
  });
});
