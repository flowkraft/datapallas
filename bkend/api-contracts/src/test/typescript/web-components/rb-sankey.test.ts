// rb-sankey's requests, events, reload and refusal, on a shipped sample report the started server runs.
// Checked at the data and event level only: the diagram itself is not drawn.
import { describeDataWidget, rowsAgree } from './data-widget.ts';

describeDataWidget({
  test: 'web-components/rb-sankey.test.ts',
  tag: 'rb-sankey',
  reportId: 'dashboard-cfo',
  componentId: 'arAging',
  requests: [
    'GET /api/reports/dashboard-cfo/config',
    'GET /api/reports/dashboard-cfo/data?componentId=arAging',
  ],
  fetched: { event: 'dataFetched', agrees: rowsAgree('/api/reports/dashboard-cfo/data?componentId=arAging') },
  reload: { how: (page, widget) => page.call(widget, 'reload'), requests: ['GET /api/reports/dashboard-cfo/data?componentId=arAging'] },
  failed: 'fetchError',
});
