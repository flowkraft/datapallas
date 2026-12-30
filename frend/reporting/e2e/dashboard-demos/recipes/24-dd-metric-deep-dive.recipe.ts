// Dashboard Demo 24, One Metric, Every Angle, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-metric-deep-dive',
  nn: 24,
  title: 'One Metric, Every Angle',
  steps: [
    {
      kind: 'filters',
      filters: [
        {
          label: 'Metric',
          asks: 'list',
          choices: 'Revenue, Orders, New customers, Tickets, Payroll cost',
          pick: 'buttons',
          required: true,
          startsWith: 'Revenue',
        },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd24-text-title',
      text: `## One Metric, Every Angle

Revenue is 17.5% up on the same span of last year and orders 27.55% up, while tickets grow 10.32% - support scales with the business rather than with the order book. Orders growing faster than revenue is the other half of that sentence: the average order is smaller than it was. November is the biggest month of the year for both, 8,273,224.34 and 3,165 orders against a May second place of 5,920,290.39, while payroll peaks in March and new customers in September. Germany leads all five metrics, revenue 3,651,821.21 of the 18,326,301.98 year to date.

Pick a metric on the left and the page asks it the review's six questions: where is it, how did it get here, what is it made of, is this month normal for the season, and where. **Weekday and hour are left out on purpose** - they mean nothing for a monthly metric like payroll. The numbers are the year to date and the same span of last year, to the same day, and they are written as plain numbers because the same tile shows money for revenue and a count for tickets.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Per month (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd24-trend-metric-per-month', table: 'dash_demo.order_lines' },
    {
      kind: 'sql',
      sql: `WITH line_totals AS (
  SELECT l.order_id AS order_id, sum(l.line_amount) AS line_total
  FROM dash_demo.order_lines l
  GROUP BY l.order_id
),
feed AS (
  -- Revenue at line grain: each order's own total spread over its lines in proportion to what they
  -- cost, so the categories below add up to the number above them.
  SELECT 'Revenue' AS metric,
         o.order_ts AS happened_at,
         o.total_amount * l.line_amount / t.line_total AS value,
         p.category AS made_of,
         g.country AS country
  FROM dash_demo.order_lines l
  JOIN line_totals t ON t.order_id = l.order_id
  JOIN dash_demo.orders o ON o.order_id = l.order_id
  JOIN dash_demo.products p ON p.product_id = l.product_id
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'Orders', o.order_ts, 1, o.channel, g.country
  FROM dash_demo.orders o
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'New customers', c.signup_date, 1, c.acquisition_channel, g.country
  FROM dash_demo.customers c
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Tickets', tk.opened_ts, 1, tk.category, g.country
  FROM dash_demo.support_tickets tk
  JOIN dash_demo.customers c ON c.customer_id = tk.customer_id
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Payroll cost', pl.period_month,
         pl.gross_pay + pl.employer_taxes + pl.benefits, d.name, g.country
  FROM dash_demo.payroll_lines pl
  JOIN dash_demo.employees e ON e.employee_id = pl.employee_id
  JOIN dash_demo.departments d ON d.department_id = e.department_id
  JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
)
SELECT date_trunc('month', f.happened_at)::DATE AS month,
       round(sum(f.value), 2) AS value
FROM feed f
WHERE f.metric = \${metric}
GROUP BY month
ORDER BY month`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it starts with WITH'] },
    { kind: 'visualizeAs', widget: 'trend' },
    { kind: 'displayConfig', widget: 'trend', config: { title: 'Per month' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 4, h: 3 } },

    // Year to date (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd24-kpi-metric-ytd', table: 'dash_demo.order_lines' },
    {
      kind: 'sql',
      sql: `WITH line_totals AS (
  SELECT l.order_id AS order_id, sum(l.line_amount) AS line_total
  FROM dash_demo.order_lines l
  GROUP BY l.order_id
),
feed AS (
  -- Revenue at line grain: each order's own total spread over its lines in proportion to what they
  -- cost, so the categories below add up to the number above them.
  SELECT 'Revenue' AS metric,
         o.order_ts AS happened_at,
         o.total_amount * l.line_amount / t.line_total AS value,
         p.category AS made_of,
         g.country AS country
  FROM dash_demo.order_lines l
  JOIN line_totals t ON t.order_id = l.order_id
  JOIN dash_demo.orders o ON o.order_id = l.order_id
  JOIN dash_demo.products p ON p.product_id = l.product_id
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'Orders', o.order_ts, 1, o.channel, g.country
  FROM dash_demo.orders o
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'New customers', c.signup_date, 1, c.acquisition_channel, g.country
  FROM dash_demo.customers c
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Tickets', tk.opened_ts, 1, tk.category, g.country
  FROM dash_demo.support_tickets tk
  JOIN dash_demo.customers c ON c.customer_id = tk.customer_id
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Payroll cost', pl.period_month,
         pl.gross_pay + pl.employer_taxes + pl.benefits, d.name, g.country
  FROM dash_demo.payroll_lines pl
  JOIN dash_demo.employees e ON e.employee_id = pl.employee_id
  JOIN dash_demo.departments d ON d.department_id = e.department_id
  JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
)
SELECT round(sum(f.value), 2) AS metric_ytd
FROM feed f
WHERE f.metric = \${metric}
  AND f.happened_at >= date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a))
  AND f.happened_at <= (SELECT a.as_of FROM dash_demo.as_of a)`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Year to date' } },
    { kind: 'place', grid: { x: 4, y: 1, w: 4, h: 3 } },

    // vs last year (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd24-kpi-vs-last-year', table: 'dash_demo.order_lines' },
    {
      kind: 'sql',
      sql: `WITH line_totals AS (
  SELECT l.order_id AS order_id, sum(l.line_amount) AS line_total
  FROM dash_demo.order_lines l
  GROUP BY l.order_id
),
feed AS (
  -- Revenue at line grain: each order's own total spread over its lines in proportion to what they
  -- cost, so the categories below add up to the number above them.
  SELECT 'Revenue' AS metric,
         o.order_ts AS happened_at,
         o.total_amount * l.line_amount / t.line_total AS value,
         p.category AS made_of,
         g.country AS country
  FROM dash_demo.order_lines l
  JOIN line_totals t ON t.order_id = l.order_id
  JOIN dash_demo.orders o ON o.order_id = l.order_id
  JOIN dash_demo.products p ON p.product_id = l.product_id
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'Orders', o.order_ts, 1, o.channel, g.country
  FROM dash_demo.orders o
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'New customers', c.signup_date, 1, c.acquisition_channel, g.country
  FROM dash_demo.customers c
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Tickets', tk.opened_ts, 1, tk.category, g.country
  FROM dash_demo.support_tickets tk
  JOIN dash_demo.customers c ON c.customer_id = tk.customer_id
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Payroll cost', pl.period_month,
         pl.gross_pay + pl.employer_taxes + pl.benefits, d.name, g.country
  FROM dash_demo.payroll_lines pl
  JOIN dash_demo.employees e ON e.employee_id = pl.employee_id
  JOIN dash_demo.departments d ON d.department_id = e.department_id
  JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
)
SELECT round(
         sum(CASE WHEN f.happened_at >= date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a))
                  THEN f.value END)
         / sum(CASE WHEN f.happened_at < date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a))
                    THEN f.value END) - 1, 4) AS vs_last_year
FROM feed f
WHERE f.metric = \${metric}
  AND ((f.happened_at >= date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a))
  AND f.happened_at <= (SELECT a.as_of FROM dash_demo.as_of a))
    OR (f.happened_at >= date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a)) - INTERVAL 1 YEAR
      AND f.happened_at <= (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 1 YEAR))`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'vs last year' } },
    { kind: 'place', grid: { x: 8, y: 1, w: 4, h: 3 } },

    // The metric over time (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd24-chart-metric-over-time', table: 'dash_demo.order_lines' },
    {
      kind: 'sql',
      sql: `WITH line_totals AS (
  SELECT l.order_id AS order_id, sum(l.line_amount) AS line_total
  FROM dash_demo.order_lines l
  GROUP BY l.order_id
),
feed AS (
  -- Revenue at line grain: each order's own total spread over its lines in proportion to what they
  -- cost, so the categories below add up to the number above them.
  SELECT 'Revenue' AS metric,
         o.order_ts AS happened_at,
         o.total_amount * l.line_amount / t.line_total AS value,
         p.category AS made_of,
         g.country AS country
  FROM dash_demo.order_lines l
  JOIN line_totals t ON t.order_id = l.order_id
  JOIN dash_demo.orders o ON o.order_id = l.order_id
  JOIN dash_demo.products p ON p.product_id = l.product_id
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'Orders', o.order_ts, 1, o.channel, g.country
  FROM dash_demo.orders o
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'New customers', c.signup_date, 1, c.acquisition_channel, g.country
  FROM dash_demo.customers c
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Tickets', tk.opened_ts, 1, tk.category, g.country
  FROM dash_demo.support_tickets tk
  JOIN dash_demo.customers c ON c.customer_id = tk.customer_id
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Payroll cost', pl.period_month,
         pl.gross_pay + pl.employer_taxes + pl.benefits, d.name, g.country
  FROM dash_demo.payroll_lines pl
  JOIN dash_demo.employees e ON e.employee_id = pl.employee_id
  JOIN dash_demo.departments d ON d.department_id = e.department_id
  JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
)
SELECT date_trunc('month', f.happened_at)::DATE AS month,
       round(sum(f.value), 2) AS value
FROM feed f
WHERE f.metric = \${metric}
GROUP BY month
ORDER BY month`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'The metric over time', numbers: [{ field: 'value', name: 'Per month' }] } },
    { kind: 'place', grid: { x: 0, y: 4, w: 12, h: 4 } },

    // What it is made of (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd24-chart-what-it-is-made-of', table: 'dash_demo.order_lines' },
    {
      kind: 'sql',
      sql: `WITH line_totals AS (
  SELECT l.order_id AS order_id, sum(l.line_amount) AS line_total
  FROM dash_demo.order_lines l
  GROUP BY l.order_id
),
feed AS (
  -- Revenue at line grain: each order's own total spread over its lines in proportion to what they
  -- cost, so the categories below add up to the number above them.
  SELECT 'Revenue' AS metric,
         o.order_ts AS happened_at,
         o.total_amount * l.line_amount / t.line_total AS value,
         p.category AS made_of,
         g.country AS country
  FROM dash_demo.order_lines l
  JOIN line_totals t ON t.order_id = l.order_id
  JOIN dash_demo.orders o ON o.order_id = l.order_id
  JOIN dash_demo.products p ON p.product_id = l.product_id
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'Orders', o.order_ts, 1, o.channel, g.country
  FROM dash_demo.orders o
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'New customers', c.signup_date, 1, c.acquisition_channel, g.country
  FROM dash_demo.customers c
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Tickets', tk.opened_ts, 1, tk.category, g.country
  FROM dash_demo.support_tickets tk
  JOIN dash_demo.customers c ON c.customer_id = tk.customer_id
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Payroll cost', pl.period_month,
         pl.gross_pay + pl.employer_taxes + pl.benefits, d.name, g.country
  FROM dash_demo.payroll_lines pl
  JOIN dash_demo.employees e ON e.employee_id = pl.employee_id
  JOIN dash_demo.departments d ON d.department_id = e.department_id
  JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
)
SELECT f.made_of AS made_of,
       round(sum(f.value), 2) AS value
FROM feed f
WHERE f.metric = \${metric}
  AND f.happened_at >= date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a))
  AND f.happened_at <= (SELECT a.as_of FROM dash_demo.as_of a)
GROUP BY f.made_of
ORDER BY value DESC`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'What it is made of', type: 'row', numbers: [{ field: 'value', name: 'Year to date' }] },
    },
    { kind: 'place', grid: { x: 0, y: 8, w: 4, h: 4 } },

    // By month of year (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd24-chart-by-month-of-year', table: 'dash_demo.order_lines' },
    {
      kind: 'sql',
      sql: `WITH line_totals AS (
  SELECT l.order_id AS order_id, sum(l.line_amount) AS line_total
  FROM dash_demo.order_lines l
  GROUP BY l.order_id
),
feed AS (
  -- Revenue at line grain: each order's own total spread over its lines in proportion to what they
  -- cost, so the categories below add up to the number above them.
  SELECT 'Revenue' AS metric,
         o.order_ts AS happened_at,
         o.total_amount * l.line_amount / t.line_total AS value,
         p.category AS made_of,
         g.country AS country
  FROM dash_demo.order_lines l
  JOIN line_totals t ON t.order_id = l.order_id
  JOIN dash_demo.orders o ON o.order_id = l.order_id
  JOIN dash_demo.products p ON p.product_id = l.product_id
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'Orders', o.order_ts, 1, o.channel, g.country
  FROM dash_demo.orders o
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'New customers', c.signup_date, 1, c.acquisition_channel, g.country
  FROM dash_demo.customers c
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Tickets', tk.opened_ts, 1, tk.category, g.country
  FROM dash_demo.support_tickets tk
  JOIN dash_demo.customers c ON c.customer_id = tk.customer_id
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Payroll cost', pl.period_month,
         pl.gross_pay + pl.employer_taxes + pl.benefits, d.name, g.country
  FROM dash_demo.payroll_lines pl
  JOIN dash_demo.employees e ON e.employee_id = pl.employee_id
  JOIN dash_demo.departments d ON d.department_id = e.department_id
  JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
)
SELECT strftime(f.happened_at, '%m %b') AS month_of_year,
       round(sum(f.value), 2) AS value
FROM feed f
WHERE f.metric = \${metric}
GROUP BY month_of_year
ORDER BY month_of_year`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'By month of year', numbers: [{ field: 'value', name: 'All years together' }] },
    },
    { kind: 'place', grid: { x: 4, y: 8, w: 4, h: 4 } },

    // By country, top 10 (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd24-chart-by-country-top-10', table: 'dash_demo.order_lines' },
    {
      kind: 'sql',
      sql: `WITH line_totals AS (
  SELECT l.order_id AS order_id, sum(l.line_amount) AS line_total
  FROM dash_demo.order_lines l
  GROUP BY l.order_id
),
feed AS (
  -- Revenue at line grain: each order's own total spread over its lines in proportion to what they
  -- cost, so the categories below add up to the number above them.
  SELECT 'Revenue' AS metric,
         o.order_ts AS happened_at,
         o.total_amount * l.line_amount / t.line_total AS value,
         p.category AS made_of,
         g.country AS country
  FROM dash_demo.order_lines l
  JOIN line_totals t ON t.order_id = l.order_id
  JOIN dash_demo.orders o ON o.order_id = l.order_id
  JOIN dash_demo.products p ON p.product_id = l.product_id
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'Orders', o.order_ts, 1, o.channel, g.country
  FROM dash_demo.orders o
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'New customers', c.signup_date, 1, c.acquisition_channel, g.country
  FROM dash_demo.customers c
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Tickets', tk.opened_ts, 1, tk.category, g.country
  FROM dash_demo.support_tickets tk
  JOIN dash_demo.customers c ON c.customer_id = tk.customer_id
  JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
  UNION ALL
  SELECT 'Payroll cost', pl.period_month,
         pl.gross_pay + pl.employer_taxes + pl.benefits, d.name, g.country
  FROM dash_demo.payroll_lines pl
  JOIN dash_demo.employees e ON e.employee_id = pl.employee_id
  JOIN dash_demo.departments d ON d.department_id = e.department_id
  JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
)
SELECT f.country AS country,
       round(sum(f.value), 2) AS value
FROM feed f
WHERE f.metric = \${metric}
  AND f.happened_at >= date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a))
  AND f.happened_at <= (SELECT a.as_of FROM dash_demo.as_of a)
GROUP BY f.country
ORDER BY value DESC
LIMIT 10`,
    },
    { kind: 'visualizeAs', widget: 'chart' },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'By country, top 10', type: 'row', numbers: [{ field: 'value', name: 'Year to date' }] },
    },
    { kind: 'place', grid: { x: 8, y: 8, w: 4, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
