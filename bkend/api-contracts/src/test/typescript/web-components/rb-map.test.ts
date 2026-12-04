// rb-map's requests, events, reload and refusal, on a shipped sample report the started server runs.
// Checked at the data and event level only: the map itself is not drawn.
import { describeDataWidget, rowsAgree } from './data-widget.ts';

describeDataWidget({
  test: 'web-components/rb-map.test.ts',
  tag: 'rb-map',
  reportId: 'dashboard-cfo',
  componentId: 'revenueByCountry',
  requests: [
    'GET /api/reports/dashboard-cfo/config',
    'GET /api/reports/dashboard-cfo/data?componentId=revenueByCountry',
  ],
  fetched: { event: 'dataFetched', agrees: rowsAgree('/api/reports/dashboard-cfo/data?componentId=revenueByCountry') },
  reload: { how: (page, widget) => page.call(widget, 'reload'), requests: ['GET /api/reports/dashboard-cfo/data?componentId=revenueByCountry'] },
  failed: 'fetchError',
});
