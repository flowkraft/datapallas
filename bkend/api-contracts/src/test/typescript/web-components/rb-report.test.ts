// rb-report's requests, events, reload and refusal, on a shipped sample report the started server runs.
// A dashboard: it shows the report's named tables and charts, each of which asks for its own part.
import { describeDataWidget } from './data-widget.ts';

describeDataWidget({
  test: 'web-components/rb-report.test.ts',
  tag: 'rb-report',
  reportId: 'dashboard-cfo',
  requests: [
    // one config for the page: its table and charts read the same one (frend/rb-webcomponents/src/shared/rb-client.ts)
    'GET /api/reports/dashboard-cfo/config',
    'GET /api/reports/dashboard-cfo/data',
    // its table
    'GET /api/reports/dashboard-cfo/data?componentId=topCustomers',
    // its charts
    'GET /api/reports/dashboard-cfo/data?componentId=revenueTrend',
    'GET /api/reports/dashboard-cfo/data?componentId=revenueByCategory',
    'GET /api/reports/dashboard-cfo/data?componentId=arAging',
    'GET /api/reports/dashboard-cfo/data?componentId=revenueByCountry',
  ],
});
