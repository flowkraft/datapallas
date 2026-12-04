// rb-value's requests, events, reload and refusal, on a shipped sample report the started server runs.
// Its config names the field and format it shows when its attributes do not.
import { describeDataWidget, rowsAgree } from './data-widget.ts';

describeDataWidget({
  test: 'web-components/rb-value.test.ts',
  tag: 'rb-value',
  reportId: 'dashboard-cfo',
  componentId: 'revenueTrend',
  attributes: { field: 'Revenue' },
  requests: [
    'GET /api/reports/dashboard-cfo/config',
    'GET /api/reports/dashboard-cfo/data?componentId=revenueTrend',
  ],
  fetched: { event: 'dataFetched', agrees: rowsAgree('/api/reports/dashboard-cfo/data?componentId=revenueTrend') },
  reload: { how: (page, widget) => page.call(widget, 'reload'), requests: ['GET /api/reports/dashboard-cfo/data?componentId=revenueTrend'] },
  failed: 'fetchError',
});
