// rb-value's requests, events, reload and refusal, on a shipped sample report the started server runs.
// Its reload is the page's `rb-value-reload` event, which names the report.
import { describeDataWidget, rowsAgree } from './data-widget.ts';

describeDataWidget({
  test: 'web-components/rb-value.test.ts',
  tag: 'rb-value',
  reportId: 'dashboard-cfo',
  componentId: 'revenueTrend',
  attributes: { field: 'Revenue' },
  requests: [
    'GET /api/reports/dashboard-cfo/data?componentId=revenueTrend',
  ],
  fetched: { event: 'dataFetched', agrees: rowsAgree('/api/reports/dashboard-cfo/data?componentId=revenueTrend') },
  reload: { how: (page) => Promise.resolve(page.announce('rb-value-reload', { reportId: 'dashboard-cfo' })), request: 'GET /api/reports/dashboard-cfo/data?componentId=revenueTrend' },
});
