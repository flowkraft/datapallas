// Dashboard Demo 15, Subscriptions: MRR & Churn (low-code): the low-code twin of 15-dd-subscriptions-mrr.recipe.ts, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-subscriptions-mrr-low-code',
  nn: 15,
  title: 'Subscriptions: MRR & Churn (low-code)',
  steps: [
    { kind: 'filters', filters: [{ label: 'Plan', column: 'dash_demo.subscriptions.plan', pick: 'several' }] },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd15-text-title',
      text: `## Subscriptions: MRR & Churn

February 2026 was the worst month of the year for retention - every cohort kept less of itself, and price is the reason 86 subscribers gave when they left - yet MRR is at a new high of 99,781.43, with 8,102.58 of it won back by expansion over the last 12 months.

Recurring revenue from the top: where MRR is and which way it is going, how many subscribers carry it, and how many left last month. Then what moved MRR over the year and why people left; then which plans hold the revenue, and whether the price change hit the older cohorts as well as the new ones. Pick one or more **plans** to read a single price point: the price change did not hit every plan alike.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // MRR per month (SQL: what was active at the end of each month)
    { kind: 'startQuery', key: 'w-dd15-trend-mrr' },
    {
      kind: 'sql',
      sql: `WITH months AS (
  SELECT CAST(date_trunc('month', (SELECT a.as_of FROM dash_demo.as_of a)) - to_months(CAST(g.i AS INTEGER)) AS DATE) AS month
  FROM generate_series(0, 11) AS g(i)
),
month_end AS (
  SELECT month,
         CAST(least(month + to_months(1) - to_days(1), (SELECT a.as_of FROM dash_demo.as_of a)) AS DATE) AS read_at
  FROM months
)
SELECT m.month AS month,
       round(sum(s.mrr), 2) AS mrr
FROM month_end m
JOIN dash_demo.subscriptions s
  ON s.start_date <= m.read_at
 AND (s.cancel_date IS NULL OR s.cancel_date > m.read_at)
WHERE true
  AND s.plan IN (\${plan})
GROUP BY m.month
ORDER BY m.month`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it starts with WITH'] },
    { kind: 'visualizeAs', widget: 'trend' },
    { kind: 'displayConfig', widget: 'trend', config: { title: 'MRR per month', currency: 'EUR' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 5, h: 3 } },

    // Active subscribers
    { kind: 'pickTable', key: 'w-dd15-kpi-active-subscribers', table: 'dash_demo.subscriptions' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'plan', operator: 'in', value: '${plan}' }, { column: 'cancel_date', operator: 'is_null' }],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['COUNT(*)', 'WHERE "plan"'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Active subscribers' } },
    { kind: 'place', grid: { x: 5, y: 1, w: 4, h: 3 } },

    // Churn last month (SQL: who left, of those who were there)
    { kind: 'startQuery', key: 'w-dd15-gauge-churn-last-month' },
    {
      kind: 'sql',
      sql: `SELECT round(count(*) FILTER (WHERE date_trunc('month', s.cancel_date) = date_trunc('month', (SELECT a.as_of FROM dash_demo.as_of a)))
             / count(*)::DOUBLE, 4) AS churn_last_month
FROM dash_demo.subscriptions s
WHERE true
  AND s.plan IN (\${plan})
  AND s.start_date < date_trunc('month', (SELECT a.as_of FROM dash_demo.as_of a))
  AND (s.cancel_date IS NULL OR s.cancel_date >= date_trunc('month', (SELECT a.as_of FROM dash_demo.as_of a)))`,
    },
    { kind: 'visualizeAs', widget: 'gauge' },
    { kind: 'displayConfig', widget: 'gauge', config: { format: 'percent', max: 0.05, bands: [0.01, 0.02] } },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 3 } },

    // MRR movement over the last 12 months (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd15-chart-waterfall-mrr-movement' },
    {
      kind: 'sql',
      sql: `SELECT CASE ch.change_type
         WHEN 'new' THEN 'New'
         WHEN 'expansion' THEN 'Expansion'
         WHEN 'reactivation' THEN 'Reactivation'
         WHEN 'contraction' THEN 'Contraction'
         ELSE 'Churn' END AS movement,
       round(sum(ch.mrr_delta), 2) AS mrr_delta
FROM dash_demo.subscription_changes ch
JOIN dash_demo.subscriptions s ON s.subscription_id = ch.subscription_id
WHERE ch.change_date > (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 12 MONTH
  AND s.plan IN (\${plan})
GROUP BY movement
ORDER BY CASE movement
           WHEN 'New' THEN 1
           WHEN 'Expansion' THEN 2
           WHEN 'Reactivation' THEN 3
           WHEN 'Contraction' THEN 4
           ELSE 5 END`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'MRR movement over the last 12 months', type: 'waterfall' } },
    { kind: 'place', grid: { x: 0, y: 4, w: 8, h: 5 } },

    // Churn reasons
    { kind: 'pickTable', key: 'w-dd15-chart-churn-reasons', table: 'dash_demo.subscriptions' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'status', operator: 'equals', value: 'cancelled' }, { column: 'plan', operator: 'in', value: '${plan}' }],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: ['cancel_reason'],
        sort: [{ column: 'count', direction: 'DESC' }],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Churn reasons', numbers: [{ field: 'count', name: 'Subscribers' }] } },
    { kind: 'place', grid: { x: 8, y: 4, w: 4, h: 5 } },

    // MRR by plan (SQL: what was active at the end of each month)
    { kind: 'startQuery', key: 'w-dd15-chart-mrr-by-plan' },
    {
      kind: 'sql',
      sql: `WITH months AS (
  SELECT CAST(date_trunc('month', (SELECT a.as_of FROM dash_demo.as_of a)) - to_months(CAST(g.i AS INTEGER)) AS DATE) AS month
  FROM generate_series(0, 11) AS g(i)
),
month_end AS (
  SELECT month,
         CAST(least(month + to_months(1) - to_days(1), (SELECT a.as_of FROM dash_demo.as_of a)) AS DATE) AS read_at
  FROM months
)
SELECT strftime(m.month, '%Y-%m') AS month,
       s.plan AS plan,
       round(sum(s.mrr), 2) AS mrr
FROM month_end m
JOIN dash_demo.subscriptions s
  ON s.start_date <= m.read_at
 AND (s.cancel_date IS NULL OR s.cancel_date > m.read_at)
WHERE true
  AND s.plan IN (\${plan})
GROUP BY m.month, s.plan
ORDER BY m.month, s.plan`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'MRR by plan', type: 'area' } },
    { kind: 'place', grid: { x: 0, y: 9, w: 6, h: 4 } },

    // Subscribers still active, by cohort, % (SQL: what is left of each month's starters, month by month)
    { kind: 'startQuery', key: 'w-dd15-pivot-subscriber-cohorts' },
    {
      kind: 'sql',
      sql: `WITH months AS (
  SELECT CAST(date_trunc('month', (SELECT a.as_of FROM dash_demo.as_of a)) - to_months(CAST(g.i AS INTEGER)) AS DATE) AS month
  FROM generate_series(0, 11) AS g(i)
)
SELECT year(s.start_date) || ' Q' || quarter(s.start_date) AS cohort,
       strftime(m.month, '%Y-%m') AS month,
       round(100.0 * count(*) FILTER (WHERE s.cancel_date IS NULL
                                        OR s.cancel_date >= m.month + to_months(1))
             / count(*), 1) AS retained_pct
FROM months m
JOIN dash_demo.subscriptions s
  ON s.start_date < m.month
 AND (s.cancel_date IS NULL OR s.cancel_date >= m.month)
WHERE true
  AND s.plan IN (\${plan})
  AND s.start_date >= DATE '2025-01-01'
GROUP BY cohort, m.month
ORDER BY cohort, m.month`,
    },
    { kind: 'visualizeAs', widget: 'pivot' },
    {
      kind: 'displayConfig',
      widget: 'pivot',
      config: {
        title: 'Subscribers still active, by cohort, %',
        rows: ['cohort'],
        cols: ['month'],
        values: ['retained_pct'],
        heat: 'heatmap',
      },
    },
    { kind: 'place', grid: { x: 6, y: 9, w: 6, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
