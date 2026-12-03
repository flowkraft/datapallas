// rb-parameters's requests, events, reload and refusal, on a shipped sample report the started server runs.
import { configAgrees, describeDataWidget } from './data-widget.ts';

describeDataWidget({
  test: 'web-components/rb-parameters.test.ts',
  tag: 'rb-parameters',
  reportId: 'par-employee-hire-dates',
  requests: [
    'GET /api/reports/par-employee-hire-dates/config',
  ],
  fetched: { event: 'configLoaded', agrees: configAgrees('par-employee-hire-dates') },
  reload: { how: (page, widget) => page.call(widget, 'fetchConfig'), request: 'GET /api/reports/par-employee-hire-dates/config' },
  failed: 'fetchError',
});
