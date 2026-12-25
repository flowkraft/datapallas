// Dashboard Demo 12, Website Traffic & Conversion (low-code): the low-code twin of 12-dd-web-funnel.recipe.ts, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-web-funnel-low-code',
  nn: 12,
  title: 'Website Traffic & Conversion (low-code)',
  steps: [
    {
      kind: 'filters',
      filters: [
        { label: 'From', id: 'dateFrom', asks: 'day', startsWith: '{dataToday:minus 11 months, startOf month}', required: true },
        { label: 'To', id: 'dateTo', asks: 'day', startsWith: '{dataToday}', required: true },
        { label: 'Device', column: 'dash_demo.web_sessions.device', pick: 'several' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd12-text-title',
      text: `## Website Traffic & Conversion

Mobile checkout to purchase fell from about 62% to 41% in June 2026 - a checkout bug - and was back at 62% in August; email visitors convert at 6.1%, about twice paid social's 2.7%.

**Sessions are sampled 1 in 8**, the way an analytics tool samples them: the table holds 60,000 of about 480,000 real sessions, and the rate is stored with the data. Counts on this page are estimated - the sample times the rate - and every label that shows one says so. Rates are worked out inside the sample, so they do not depend on the rate at all.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Estimated sessions (sampled 1 in 8) (SQL: the count, times the sampling)
    { kind: 'startQuery', key: 'w-dd12-kpi-estimated-sessions' },
    {
      kind: 'sql',
      sql: `SELECT count(*) * (SELECT a.web_session_sample_rate FROM dash_demo.as_of a) AS estimated_sessions
FROM dash_demo.web_sessions s
WHERE true
  AND s.started_ts >= \${dateFrom}
  AND s.started_ts < \${dateTo__next_day}
  AND s.device IN (\${device})`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it asks another query inside it'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Estimated sessions (sampled 1 in 8)' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 4, h: 3 } },

    // Conversion rate
    { kind: 'pickTable', key: 'w-dd12-gauge-conversion-rate', table: 'dash_demo.web_sessions' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'conversion', formula: 'IF(purchased, 1, 0)' }],
        filters: [
          { column: 'started_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'device', operator: 'in', value: '${device}' },
        ],
        summarize: [{ aggregation: 'AVG', field: 'conversion' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['AS "conversion_avg"', 'WHERE "started_ts"'] },
    { kind: 'visualizeAs', widget: 'gauge' },
    {
      kind: 'displayConfig',
      widget: 'gauge',
      config: { title: 'Conversion rate', format: 'percent', min: 0, max: 0.08, bands: [0.03, 0.05] },
    },
    { kind: 'place', grid: { x: 4, y: 1, w: 3, h: 3 } },

    // Sessions per week (sampled 1 in 8)
    { kind: 'pickTable', key: 'w-dd12-trend-sessions-per-week', table: 'dash_demo.web_sessions' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'started_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'device', operator: 'in', value: '${device}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: [{ column: 'started_ts', by: 'week' }],
      },
    },
    { kind: 'visualizeAs', widget: 'trend' },
    { kind: 'displayConfig', widget: 'trend', config: { title: 'Sessions per week (sampled 1 in 8)' } },
    { kind: 'place', grid: { x: 7, y: 1, w: 5, h: 3 } },

    // Session to product to cart to checkout to purchase (SQL: the five steps are five columns of one row)
    { kind: 'startQuery', key: 'w-dd12-chart-funnel' },
    {
      kind: 'sql',
      sql: `WITH scope AS (
  SELECT s.reached_product AS reached_product,
         s.reached_cart AS reached_cart,
         s.reached_checkout AS reached_checkout,
         s.purchased AS purchased
  FROM dash_demo.web_sessions s
  WHERE true
    AND s.started_ts >= \${dateFrom}
    AND s.started_ts < \${dateTo__next_day}
    AND s.device IN (\${device})
),
steps AS (
  SELECT 1 AS ord, 'Session' AS step, count(*) AS sessions FROM scope
  UNION ALL SELECT 2, 'Reached product', count(CASE WHEN reached_product THEN 1 END) FROM scope
  UNION ALL SELECT 3, 'Reached cart', count(CASE WHEN reached_cart THEN 1 END) FROM scope
  UNION ALL SELECT 4, 'Reached checkout', count(CASE WHEN reached_checkout THEN 1 END) FROM scope
  UNION ALL SELECT 5, 'Purchased', count(CASE WHEN purchased THEN 1 END) FROM scope
)
SELECT step AS step,
       sessions AS sessions,
       round(100.0 * sessions / (SELECT max(sessions) FROM steps), 2) AS pct_of_sessions
FROM steps
ORDER BY ord`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Session to product to cart to checkout to purchase', type: 'funnel', numbers: [{ field: 'sessions' }] },
    },
    { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 5 } },

    // Sessions per week by device (sampled 1 in 8)
    { kind: 'pickTable', key: 'w-dd12-chart-sessions-per-week-by-device', table: 'dash_demo.web_sessions' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'started_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'device', operator: 'in', value: '${device}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: [{ column: 'started_ts', by: 'week' }, 'device'],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Sessions per week by device (sampled 1 in 8)' } },
    { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 5 } },

    // Checkout to purchase % per month - filter to mobile for the June story
    { kind: 'pickTable', key: 'w-dd12-chart-mobile-checkout-per-month', table: 'dash_demo.web_sessions' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'to_purchase', formula: 'IF(purchased, 100, 0)' }],
        filters: [
          { column: 'started_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'device', operator: 'in', value: '${device}' },
          { column: 'reached_checkout', operator: 'equals', value: 'true' },
        ],
        summarize: [{ aggregation: 'AVG', field: 'to_purchase' }],
        groupBy: [{ column: 'started_ts', by: 'month' }],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Checkout to purchase % per month - filter to mobile for the June story',
        numbers: [{ field: 'to_purchase_avg', name: 'Checkout to purchase %' }],
      },
    },
    { kind: 'place', grid: { x: 0, y: 9, w: 6, h: 4 } },

    // Sessions by weekday and hour
    { kind: 'pickTable', key: 'w-dd12-pivot-sessions-weekday-hour', table: 'dash_demo.web_sessions' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'started_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'device', operator: 'in', value: '${device}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: [{ column: 'started_ts', by: 'day-of-week' }, { column: 'started_ts', by: 'hour-of-day' }],
      },
    },
    { kind: 'visualizeAs', widget: 'pivot' },
    {
      kind: 'displayConfig',
      widget: 'pivot',
      config: {
        title: 'Sessions by weekday and hour',
        rows: ['started_ts'],
        cols: ['started_hour'],
        values: ['count'],
        heat: 'heatmap',
        colTotals: false,
      },
    },
    { kind: 'place', grid: { x: 6, y: 9, w: 6, h: 4 } },

    // Conversion rate by traffic source
    { kind: 'pickTable', key: 'w-dd12-chart-conversion-by-traffic-source', table: 'dash_demo.web_sessions' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'conversion', formula: 'IF(purchased, 100, 0)' }],
        filters: [
          { column: 'started_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'device', operator: 'in', value: '${device}' },
        ],
        summarize: [{ aggregation: 'AVG', field: 'conversion' }],
        groupBy: ['traffic_source'],
        sort: [{ column: 'conversion_avg', direction: 'DESC' }],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Conversion rate by traffic source', numbers: [{ field: 'conversion_avg', name: 'Conversion %' }] },
    },
    { kind: 'place', grid: { x: 0, y: 13, w: 12, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
