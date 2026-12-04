// rb-tabulator's requests, events, reload and refusal, on a shipped sample report the started server runs.
import { describeDataWidget, rowsAgree } from './data-widget.ts';

describeDataWidget({
  test: 'web-components/rb-tabulator.test.ts',
  tag: 'rb-tabulator',
  reportId: 'dashboard-cfo',
  componentId: 'topCustomers',
  requests: [
    'GET /api/reports/dashboard-cfo/config',
    'GET /api/reports/dashboard-cfo/data?componentId=topCustomers',
  ],
  fetched: { event: 'dataFetched', agrees: rowsAgree('/api/reports/dashboard-cfo/data?componentId=topCustomers') },
  reload: { how: (page, widget) => page.call(widget, 'reload'), requests: ['GET /api/reports/dashboard-cfo/data?componentId=topCustomers'] },
  failed: 'fetchError',
});
