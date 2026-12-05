// rb-slicer's requests, events, reload and refusal, on a shipped sample report the started server runs.
import assert from 'node:assert/strict';

import { startedServer } from '../common/server.ts';
import { describeDataWidget } from './data-widget.ts';

/** The values it offers are the distinct values of its field in the rows the server answers. */
async function slicerValuesAgree(detail: unknown, embedToken: string): Promise<void> {
  const answered = await fetch(`${startedServer().baseUrl}/api/reports/dashboard-cfo/data?componentId=revenueByCategory`, { headers: { 'X-Embed-Token': embedToken } });
  const body: { data?: { Category?: unknown }[] } = await answered.json();
  const values = new Set((body.data ?? []).map((row) => row.Category));
  const offered = typeof detail === 'object' && detail !== null && 'totalRows' in detail ? detail.totalRows : undefined;
  assert.equal(offered, values.size, 'It offers a value per distinct Category of the rows the server answers');
}

describeDataWidget({
  test: 'web-components/rb-slicer.test.ts',
  tag: 'rb-slicer',
  reportId: 'dashboard-cfo',
  componentId: 'revenueByCategory',
  attributes: { field: 'Category' },
  requests: [
    'GET /api/reports/dashboard-cfo/config',
    'GET /api/reports/dashboard-cfo/data?componentId=revenueByCategory',
  ],
  fetched: { event: 'dataFetched', agrees: slicerValuesAgree },
  reload: { how: (page, widget) => page.call(widget, 'reload'), requests: ['GET /api/reports/dashboard-cfo/data?componentId=revenueByCategory'] },
  failed: 'fetchError',
});
