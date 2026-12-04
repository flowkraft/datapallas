// rb-pivot-table's requests, events, reload and refusal, on a shipped sample report the started server runs.
import { describeDataWidget, rowsAgree } from './data-widget.ts';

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
