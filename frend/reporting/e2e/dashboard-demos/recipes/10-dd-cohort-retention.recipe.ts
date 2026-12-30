// Dashboard Demo 10, Cohort Retention, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-cohort-retention',
  nn: 10,
  title: 'Cohort Retention',
  steps: [
    {
      kind: 'filters',
      filters: [
        {
          label: 'Customer type',
          id: 'customerType',
          asks: 'list',
          choices: 'all=All, business, consumer',
          pick: 'buttons',
          required: true,
          startsWith: 'all',
        },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd10-text-title',
      text: `## Cohort Retention

Cohorts from March 2025 still have 48% of their customers ordering around month 6, about 7 points more than the cohorts before it.

A cohort counts as retained at a period when it ordered in the window around it: the month either side for the monthly cohorts, the quarter either side for the quarterly business ones. Business accounts are read by quarter because they are fewer and larger - a monthly business cohort is small enough for one account to move a cell by three points.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Retention by cohort (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd10-pivot-cohorts', table: 'dash_demo.orders' },
    {
      kind: 'sql',
      sql: `WITH base AS (
  SELECT c.customer_id AS customer_id,
         c.signup_date AS signup_date,
         CASE WHEN \${customerType} = 'business'
              THEN CAST(year(c.signup_date) AS VARCHAR) || ' Q' || CAST(quarter(c.signup_date) AS VARCHAR)
              ELSE strftime(date_trunc('month', c.signup_date), '%Y-%m') END AS cohort,
         CASE WHEN \${customerType} = 'business' THEN 3 ELSE 1 END AS step
  FROM dash_demo.customers c
  WHERE true
  AND (\${customerType} = 'all' OR c.customer_type = \${customerType})
),
periods AS (SELECT unnest(range(1, 13)) AS n)
SELECT b.cohort AS cohort,
       lpad(CAST(p.n AS VARCHAR), 2, '0') AS periods_since_signup,
       round(100.0 * count(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM dash_demo.orders o
                                  WHERE o.customer_id = b.customer_id
                                    AND o.status <> 'cancelled'
                                    AND o.order_ts >= b.signup_date + (p.n - 1) * b.step * INTERVAL 1 MONTH
                                    AND o.order_ts < b.signup_date + (p.n + 1) * b.step * INTERVAL 1 MONTH)
                                THEN b.customer_id END)
                   / count(DISTINCT b.customer_id), 2) AS retention_pct
FROM base b
CROSS JOIN periods p
GROUP BY 1, 2
ORDER BY 1, 2`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it starts with WITH'] },
    { kind: 'visualizeAs', widget: 'pivot' },
    {
      kind: 'displayConfig',
      widget: 'pivot',
      config: {
        title: 'Retention by cohort',
        rows: ['cohort'],
        cols: ['periods_since_signup'],
        values: ['retention_pct'],
        heat: 'heatmap',
      },
    },
    { kind: 'place', grid: { x: 0, y: 1, w: 12, h: 6 } },

    // Retention curve: the ten months either side of March 2025 (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd10-chart-retention-curve', table: 'dash_demo.orders' },
    {
      kind: 'sql',
      sql: `WITH base AS (
  SELECT c.customer_id AS customer_id,
         c.signup_date AS signup_date,
         1 AS step,
         CASE WHEN c.signup_date < DATE '2025-03-01' THEN 'before March 2025'
              ELSE 'from March 2025' END AS cohort_group
  FROM dash_demo.customers c
  WHERE ((c.signup_date >= DATE '2024-03-01' AND c.signup_date < DATE '2025-01-01')
      OR (c.signup_date >= DATE '2025-03-01' AND c.signup_date < DATE '2026-01-01'))
  AND (\${customerType} = 'all' OR c.customer_type = \${customerType})
),
periods AS (SELECT unnest(range(1, 13)) AS n)
SELECT p.n AS month_since_signup,
       b.cohort_group AS cohort_group,
       round(100.0 * count(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM dash_demo.orders o
                                  WHERE o.customer_id = b.customer_id
                                    AND o.status <> 'cancelled'
                                    AND o.order_ts >= b.signup_date + (p.n - 1) * b.step * INTERVAL 1 MONTH
                                    AND o.order_ts < b.signup_date + (p.n + 1) * b.step * INTERVAL 1 MONTH)
                                THEN b.customer_id END)
                   / count(DISTINCT b.customer_id), 2) AS retention_pct
FROM base b
CROSS JOIN periods p
GROUP BY 1, 2
ORDER BY 1, 2`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Retention curve: the ten months either side of March 2025' } },
    { kind: 'place', grid: { x: 0, y: 7, w: 8, h: 4 } },

    // Average 6-month retention (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd10-value-average-6-month-retention', table: 'dash_demo.orders' },
    {
      kind: 'sql',
      sql: `SELECT round(1.0 * count(CASE WHEN EXISTS (SELECT 1 FROM dash_demo.orders o
                                           WHERE o.customer_id = c.customer_id
                                             AND o.status <> 'cancelled'
                                             AND o.order_ts >= c.signup_date + INTERVAL 5 MONTH
                                             AND o.order_ts < c.signup_date + INTERVAL 7 MONTH)
                          THEN 1 END) / count(*), 4) AS retention_pct
FROM dash_demo.customers c
WHERE c.signup_date >= DATE '2024-01-01'
  AND c.signup_date < DATE '2026-04-01'
  AND (\${customerType} = 'all' OR c.customer_type = \${customerType})`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Average 6-month retention' } },
    { kind: 'place', grid: { x: 8, y: 7, w: 4, h: 2 } },

    { kind: 'publish' },
  ],
};

export default recipe;
