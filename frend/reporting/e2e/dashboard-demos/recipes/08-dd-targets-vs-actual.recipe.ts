// Dashboard Demo 08, Targets vs Actual, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-targets-vs-actual',
  nn: 8,
  title: 'Targets vs Actual',
  steps: [
    {
      kind: 'filters',
      filters: [
        {
          label: 'Year',
          asks: 'list',
          values: 'date',
          required: true,
          startsWith: '{dataToday:startOf year}',
          choices: `SELECT DISTINCT CAST(date_trunc('year', month) AS VARCHAR) AS value, CAST(year(month) AS VARCHAR) AS label
FROM dash_demo.sales_targets
ORDER BY value DESC`,
        },
        { label: 'Region', column: 'dash_demo.sales_targets.region', pick: 'buttons' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd08-text-title',
      text: `## Targets vs Actual

EMEA is at 103% of target and APAC at 85%, with NA and LATAM on plan.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // EMEA vs target (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd08-progress-emea' },
    {
      kind: 'sql',
      sql: `SELECT round(sum(a.actual) / sum(t.revenue_target), 4) AS pct_of_target
FROM dash_demo.sales_targets t
LEFT JOIN (SELECT date_trunc('month', o.order_ts) AS m,
                  g.region AS region,
                  sum(o.total_amount) AS actual
           FROM dash_demo.orders o
           JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
           WHERE o.status <> 'cancelled'
           GROUP BY 1, 2
          ) a ON a.m = t.month AND a.region = t.region
WHERE year(t.month) = year(CAST(\${year} AS DATE))
  AND t.region = 'EMEA'`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it reads several tables together (JOIN)'] },
    { kind: 'visualizeAs', widget: 'progress' },
    { kind: 'displayConfig', widget: 'progress', config: { title: 'EMEA vs target', format: 'percent', goal: 1 } },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 2 } },

    // NA vs target (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd08-progress-na' },
    {
      kind: 'sql',
      sql: `SELECT round(sum(a.actual) / sum(t.revenue_target), 4) AS pct_of_target
FROM dash_demo.sales_targets t
LEFT JOIN (SELECT date_trunc('month', o.order_ts) AS m,
                  g.region AS region,
                  sum(o.total_amount) AS actual
           FROM dash_demo.orders o
           JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
           WHERE o.status <> 'cancelled'
           GROUP BY 1, 2
          ) a ON a.m = t.month AND a.region = t.region
WHERE year(t.month) = year(CAST(\${year} AS DATE))
  AND t.region = 'NA'`,
    },
    { kind: 'visualizeAs', widget: 'progress' },
    { kind: 'displayConfig', widget: 'progress', config: { title: 'NA vs target', format: 'percent', goal: 1 } },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 2 } },

    // APAC vs target (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd08-progress-apac' },
    {
      kind: 'sql',
      sql: `SELECT round(sum(a.actual) / sum(t.revenue_target), 4) AS pct_of_target
FROM dash_demo.sales_targets t
LEFT JOIN (SELECT date_trunc('month', o.order_ts) AS m,
                  g.region AS region,
                  sum(o.total_amount) AS actual
           FROM dash_demo.orders o
           JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
           WHERE o.status <> 'cancelled'
           GROUP BY 1, 2
          ) a ON a.m = t.month AND a.region = t.region
WHERE year(t.month) = year(CAST(\${year} AS DATE))
  AND t.region = 'APAC'`,
    },
    { kind: 'visualizeAs', widget: 'progress' },
    { kind: 'displayConfig', widget: 'progress', config: { title: 'APAC vs target' } },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 2 } },

    // LATAM vs target (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd08-progress-latam' },
    {
      kind: 'sql',
      sql: `SELECT round(sum(a.actual) / sum(t.revenue_target), 4) AS pct_of_target
FROM dash_demo.sales_targets t
LEFT JOIN (SELECT date_trunc('month', o.order_ts) AS m,
                  g.region AS region,
                  sum(o.total_amount) AS actual
           FROM dash_demo.orders o
           JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
           WHERE o.status <> 'cancelled'
           GROUP BY 1, 2
          ) a ON a.m = t.month AND a.region = t.region
WHERE year(t.month) = year(CAST(\${year} AS DATE))
  AND t.region = 'LATAM'`,
    },
    { kind: 'visualizeAs', widget: 'progress' },
    { kind: 'displayConfig', widget: 'progress', config: { title: 'LATAM vs target', format: 'percent', goal: 1 } },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 2 } },

    // Monthly revenue vs target (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd08-chart-monthly-revenue-vs-target' },
    {
      kind: 'sql',
      sql: `SELECT strftime(t.month, '%Y-%m') AS month,
       round(sum(a.actual), 2) AS actual,
       round(sum(t.revenue_target), 2) AS revenue_target
FROM dash_demo.sales_targets t
LEFT JOIN (SELECT date_trunc('month', o.order_ts) AS m,
                  g.region AS region,
                  sum(o.total_amount) AS actual
           FROM dash_demo.orders o
           JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
           WHERE o.status <> 'cancelled'
           GROUP BY 1, 2
          ) a ON a.m = t.month AND a.region = t.region
WHERE year(t.month) = year(CAST(\${year} AS DATE))
  AND t.region = \${region}
GROUP BY 1
ORDER BY 1`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Monthly revenue vs target',
        type: 'combo',
        numbers: [{ field: 'actual' }, { field: 'revenue_target', name: 'Target' }],
        currency: 'EUR',
      },
    },
    { kind: 'place', grid: { x: 0, y: 3, w: 8, h: 4 } },

    // YTD attainment (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd08-gauge-ytd-attainment' },
    {
      kind: 'sql',
      sql: `SELECT round(sum(a.actual) / sum(t.revenue_target), 4) AS pct_of_target
FROM dash_demo.sales_targets t
LEFT JOIN (SELECT date_trunc('month', o.order_ts) AS m,
                  g.region AS region,
                  sum(o.total_amount) AS actual
           FROM dash_demo.orders o
           JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
           WHERE o.status <> 'cancelled'
           GROUP BY 1, 2
          ) a ON a.m = t.month AND a.region = t.region
WHERE year(t.month) = year(CAST(\${year} AS DATE))
  AND t.region = \${region}`,
    },
    { kind: 'visualizeAs', widget: 'gauge' },
    { kind: 'displayConfig', widget: 'gauge', config: { title: 'YTD attainment', max: 1.5, bands: [1] } },
    { kind: 'place', grid: { x: 8, y: 3, w: 4, h: 4 } },

    // Variance to target by region and month, % (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd08-pivot-variance-by-region-month' },
    {
      kind: 'sql',
      sql: `SELECT t.region AS region,
       strftime(t.month, '%Y-%m') AS month,
       round(100.0 * (coalesce(a.actual, 0) - t.revenue_target)
                   / t.revenue_target, 2) AS variance_pct
FROM dash_demo.sales_targets t
LEFT JOIN (SELECT date_trunc('month', o.order_ts) AS m,
                  g.region AS region,
                  sum(o.total_amount) AS actual
           FROM dash_demo.orders o
           JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
           WHERE o.status <> 'cancelled'
           GROUP BY 1, 2
          ) a ON a.m = t.month AND a.region = t.region
WHERE year(t.month) = year(CAST(\${year} AS DATE))
ORDER BY 1, 2`,
    },
    { kind: 'visualizeAs', widget: 'pivot' },
    {
      kind: 'displayConfig',
      widget: 'pivot',
      config: {
        title: 'Variance to target by region and month, %',
        rows: ['region'],
        cols: ['month'],
        values: ['variance_pct'],
        heat: 'heatmap',
      },
    },
    { kind: 'place', grid: { x: 0, y: 7, w: 12, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
