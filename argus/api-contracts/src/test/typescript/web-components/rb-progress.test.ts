// rb-progress's requests, events, reload and refusal, on a shipped sample report the started server runs.
import { describeDataWidget, rowsAgree } from './data-widget.ts';

describeDataWidget({
  test: 'web-components/rb-progress.test.ts',
  tag: 'rb-progress',
  reportId: 'dashboard-cfo',
  componentId: 'revenueTrend',
  requests: [
    'GET /api/reports/dashboard-cfo/config',
    'GET /api/reports/dashboard-cfo/data?componentId=revenueTrend',
  ],
  fetched: { event: 'dataFetched', agrees: rowsAgree('/api/reports/dashboard-cfo/data?componentId=revenueTrend') },
  reload: { how: (page, widget) => page.call(widget, 'reload'), requests: ['GET /api/reports/dashboard-cfo/data?componentId=revenueTrend'] },
  failed: 'fetchError',
});
