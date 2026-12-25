// Dashboard Demo 06, Seasonality & Peak Times, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-seasonality',
  nn: 6,
  title: 'Seasonality & Peak Times',
  steps: [
    { kind: 'filters', filters: [{ label: 'Channel', column: 'dash_demo.orders.channel' }] },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd06-text-title',
      text: `## Seasonality & Peak Times

Orders peak on Monday evenings, 19:00-21:00, with Monday 20:00 the busiest hour of the week, while sales-rep orders peak on Monday at 13:00. November is about 2.3 times an average month and the Black Friday days run about 4 times an average day; the 25th to the 27th of any month bring about 25% more orders than an average day, and August runs a third below an average month.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Orders by weekday and hour
    { kind: 'pickTable', key: 'w-dd06-pivot-weekday-hour', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'channel', operator: 'equals', value: '${channel}' }],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: [{ column: 'order_ts', by: 'day-of-week' }, { column: 'order_ts', by: 'hour-of-day' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['COUNT(*)', 'WHERE "channel"'] },
    { kind: 'visualizeAs', widget: 'pivot' },
    {
      kind: 'displayConfig',
      widget: 'pivot',
      config: {
        title: 'Orders by weekday and hour',
        rows: ['order_ts'],
        cols: ['order_hour'],
        values: ['count'],
        heat: 'heatmap',
        rowTotals: false,
        colTotals: false,
      },
    },
    { kind: 'place', grid: { x: 0, y: 1, w: 12, h: 5 } },

    // Orders by month of year
    { kind: 'pickTable', key: 'w-dd06-chart-orders-by-month-of-year', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'channel', operator: 'equals', value: '${channel}' }],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: [{ column: 'order_ts', by: 'month-of-year' }],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Orders by month of year', numbers: [{ field: 'count', name: 'Orders' }] } },
    { kind: 'place', grid: { x: 0, y: 6, w: 6, h: 4 } },

    // Average orders per day, by day of month (SQL: an average of the counts per day)
    { kind: 'startQuery', key: 'w-dd06-chart-average-by-day-of-month' },
    {
      kind: 'sql',
      sql: `WITH per_day AS (
  SELECT date_trunc('month', o.order_ts) AS month,
         day(o.order_ts) AS day_of_month,
         count(*) AS n
  FROM dash_demo.orders o
  WHERE o.channel = \${channel}
  GROUP BY 1, 2
), month_average AS (
  SELECT month, avg(n) AS avg_n FROM per_day GROUP BY 1
)
SELECT p.day_of_month AS day_of_month,
       round(avg(p.n), 2) AS avg_orders,
       round(100.0 * avg(p.n / m.avg_n), 4) AS pct_of_daily_average
FROM per_day p
JOIN month_average m USING (month)
GROUP BY 1
ORDER BY 1`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it starts with WITH'] },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Average orders per day, by day of month', type: 'bar', numbers: [{ field: 'avg_orders', name: 'Average orders' }] },
    },
    { kind: 'place', grid: { x: 6, y: 6, w: 6, h: 4 } },

    // Daily orders around last year's Black Friday, 1 November - 15 December
    { kind: 'pickTable', key: 'w-dd06-chart-daily-orders-black-friday', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'order_ts', operator: 'between', value: '2025-11-01', valueTo: '2025-12-15' },
          { column: 'channel', operator: 'equals', value: '${channel}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: [{ column: 'order_ts', by: 'day' }],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Daily orders around last year\'s Black Friday, 1 November - 15 December',
        numbers: [{ field: 'count', name: 'Orders' }],
      },
    },
    { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
