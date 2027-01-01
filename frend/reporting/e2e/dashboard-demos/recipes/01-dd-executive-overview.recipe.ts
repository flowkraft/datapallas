// Dashboard Demo 01, Executive Overview, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-executive-overview',
  nn: 1,
  title: 'Executive Overview',
  steps: [
    { kind: 'settings', settings: { currency: 'EUR' } },
    {
      kind: 'filters',
      filters: [
        {
          label: 'Year',
          asks: 'list',
          values: 'date',
          required: true,
          startsWith: '{dataToday:startOf year}',
          choices: `SELECT DISTINCT CAST(CAST(date_trunc('year', order_ts) AS DATE) AS VARCHAR) AS value, CAST(year(order_ts) AS VARCHAR) AS label
FROM dash_demo.orders
ORDER BY value DESC`,
        },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd01-text-title',
      text: `## Executive Overview

Revenue is up about 18% on the same nine months last year, and everything is on target except APAC sales and receivables.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Revenue YTD vs last year (SQL: the same days of two years)
    { kind: 'pickTable', key: 'w-dd01-kpi-revenue', table: 'dash_demo.orders' },
    {
      kind: 'sql',
      sql: `SELECT date_trunc('year', o.order_ts) AS year_start,
       round(sum(o.total_amount), 2) AS revenue
FROM dash_demo.orders o
WHERE o.status <> 'cancelled'
  AND year(o.order_ts) >= year(least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a))) - 1
  AND CAST(o.order_ts AS DATE) <= CASE WHEN year(o.order_ts) = year(least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a))) THEN least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a)) ELSE least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a)) - INTERVAL 1 YEAR END
GROUP BY 1
ORDER BY 1`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it asks another query inside it'] },
    { kind: 'visualizeAs', widget: 'trend' },
    { kind: 'displayConfig', widget: 'trend', config: { title: 'Revenue YTD vs last year' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 2 } },

    // Revenue vs annual target (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd01-kpi-revenue-vs-target', table: 'dash_demo.orders' },
    {
      kind: 'sql',
      sql: `SELECT round((SELECT sum(o.total_amount) FROM dash_demo.orders o
                WHERE o.status <> 'cancelled'
                  AND year(o.order_ts) = year(CAST(\${year} AS DATE)))
       / (SELECT sum(t.revenue_target) FROM dash_demo.sales_targets t
          WHERE year(t.month) = year(CAST(\${year} AS DATE))), 4) AS pct_of_target`,
    },
    { kind: 'visualizeAs', widget: 'progress' },
    { kind: 'displayConfig', widget: 'progress', config: { title: 'Revenue vs annual target' } },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 2 } },

    // MRR (SQL: the subscriptions of one day, the last one of the year)
    { kind: 'pickTable', key: 'w-dd01-kpi-mrr', table: 'dash_demo.subscriptions' },
    {
      kind: 'sql',
      sql: `SELECT round(sum(s.mrr), 2) AS mrr
FROM dash_demo.subscriptions s
WHERE s.start_date <= least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a))
  AND (s.cancel_date IS NULL OR s.cancel_date > least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a)))`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'MRR' } },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 2 } },

    // DSO, days (SQL: what is owed against what was billed)
    { kind: 'pickTable', key: 'w-dd01-kpi-dso', table: 'dash_demo.invoices' },
    {
      kind: 'sql',
      sql: `SELECT round(365.0
       * (SELECT sum(i.amount + i.tax_amount) FROM dash_demo.invoices i
          WHERE i.issue_date <= least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a))
            AND (i.last_paid_date IS NULL OR i.last_paid_date > least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a))))
       / (SELECT sum(i.amount + i.tax_amount) FROM dash_demo.invoices i
          WHERE i.issue_date > least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a)) - INTERVAL 365 DAY
            AND i.issue_date <= least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a))), 2) AS dso_days`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'DSO, days' } },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 2 } },

    // On-time delivery % (SQL: the year is one choice in the filter, and two ends in the question)
    { kind: 'pickTable', key: 'w-dd01-kpi-on-time', table: 'dash_demo.orders' },
    {
      kind: 'sql',
      sql: `SELECT round(1.0 * count(CASE WHEN CAST(o.delivered_ts AS DATE) <= o.promised_date THEN 1 END) / count(*), 4) AS on_time_pct
FROM dash_demo.orders o
WHERE o.delivered_ts IS NOT NULL
  AND year(o.delivered_ts) = year(CAST(\${year} AS DATE))`,
    },
    { kind: 'visualizeAs', widget: 'gauge' },
    { kind: 'displayConfig', widget: 'gauge', config: { title: 'On-time delivery %', bands: [0.925] } },
    { kind: 'place', grid: { x: 0, y: 3, w: 3, h: 3 } },

    // Headcount (SQL: who was there on one day, the last one of the year)
    { kind: 'pickTable', key: 'w-dd01-kpi-headcount', table: 'dash_demo.employees' },
    {
      kind: 'sql',
      sql: `SELECT count(*) AS headcount
FROM dash_demo.employees e
WHERE e.hire_date <= least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a))
  AND (e.termination_date IS NULL OR e.termination_date > least(make_date(year(CAST(\${year} AS DATE)), 12, 31), (SELECT a.as_of FROM dash_demo.as_of a)))`,
    },
    { kind: 'place', grid: { x: 3, y: 3, w: 3, h: 2 } },

    // Gross margin % (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd01-kpi-gross-margin', table: 'dash_demo.order_lines' },
    {
      kind: 'sql',
      sql: `SELECT round(sum(l.line_amount - l.line_cost) / sum(l.line_amount), 4) AS gross_margin_pct
FROM dash_demo.order_lines l
JOIN dash_demo.orders o USING (order_id)
WHERE o.status <> 'cancelled'
  AND year(o.order_ts) = year(CAST(\${year} AS DATE))`,
    },
    { kind: 'place', grid: { x: 6, y: 3, w: 3, h: 2 } },

    // SLA met % (SQL: the year is one choice in the filter, and two ends in the question)
    { kind: 'pickTable', key: 'w-dd01-kpi-sla-met', table: 'dash_demo.support_tickets' },
    {
      kind: 'sql',
      sql: `SELECT round(1.0 * count(CASE WHEN NOT t.sla_breached THEN 1 END) / count(*), 4) AS sla_met_pct
FROM dash_demo.support_tickets t
WHERE year(t.opened_ts) = year(CAST(\${year} AS DATE))`,
    },
    { kind: 'visualizeAs', widget: 'gauge' },
    { kind: 'displayConfig', widget: 'gauge', config: { bands: [0.9] } },
    { kind: 'place', grid: { x: 9, y: 3, w: 3, h: 3 } },

    // Revenue actual vs target per month (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd01-chart-revenue-vs-target', table: 'dash_demo.orders' },
    {
      kind: 'sql',
      sql: `SELECT strftime(a.month, '%Y-%m') AS month,
       round(a.revenue, 2) AS revenue,
       round(t.revenue_target, 2) AS revenue_target
FROM (SELECT date_trunc('month', o.order_ts) AS month, sum(o.total_amount) AS revenue
      FROM dash_demo.orders o
      WHERE o.status <> 'cancelled'
        AND year(o.order_ts) = year(CAST(\${year} AS DATE))
      GROUP BY 1) a
LEFT JOIN (SELECT s.month AS month, sum(s.revenue_target) AS revenue_target
           FROM dash_demo.sales_targets s
           WHERE year(s.month) = year(CAST(\${year} AS DATE))
           GROUP BY 1) t ON t.month = a.month
ORDER BY a.month`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Revenue actual vs target per month',
        type: 'combo',
        numbers: [{ field: 'revenue' }, { field: 'revenue_target', name: 'Target' }],
      },
    },
    { kind: 'place', grid: { x: 0, y: 6, w: 12, h: 4 } },

    { kind: 'addElement', element: 'divider', key: 'w-dd01-divider' },
    { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 1 } },

    // KPIs against their targets (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd01-table-off-target', table: 'dash_demo.kpi_targets' },
    {
      kind: 'sql',
      sql: `WITH picked AS (
  SELECT CASE WHEN count(*) = 1 THEN min(r.y)
              ELSE (SELECT year(a.as_of) FROM dash_demo.as_of a) END AS y
  FROM range(1, 10000) AS r(y)
  WHERE r.y = year(CAST(\${year} AS DATE))
),
p AS (
  SELECT k.y AS y, least(make_date(k.y, 12, 31), (SELECT a.as_of FROM dash_demo.as_of a)) AS cutoff
  FROM picked k
),
measured AS (
  SELECT t.region AS area, 'revenue_vs_plan' AS kpi,
         round(100.0 * sum(o.actual) / sum(t.revenue_target), 2) AS actual
  FROM dash_demo.sales_targets t
  LEFT JOIN (SELECT date_trunc('month', o.order_ts) AS m, g.region AS region, sum(o.total_amount) AS actual
             FROM dash_demo.orders o
             JOIN dash_demo.geo_cities g USING (city_id)
             WHERE o.status <> 'cancelled'
             GROUP BY 1, 2) o ON o.m = t.month AND o.region = t.region
  JOIN p ON year(t.month) = p.y
  GROUP BY t.region
  UNION ALL
  SELECT 'Company', 'gross_margin',
         round(100.0 * sum(l.line_amount - l.line_cost) / sum(l.line_amount), 2)
  FROM dash_demo.order_lines l
  JOIN dash_demo.orders o USING (order_id)
  JOIN p ON year(o.order_ts) = p.y
  WHERE o.status <> 'cancelled'
  UNION ALL
  SELECT 'Finance', 'days_sales_outstanding',
         round(365.0
           * (SELECT sum(i.amount + i.tax_amount) FROM dash_demo.invoices i
              WHERE i.issue_date <= p.cutoff AND (i.last_paid_date IS NULL OR i.last_paid_date > p.cutoff))
           / (SELECT sum(i.amount + i.tax_amount) FROM dash_demo.invoices i
              WHERE i.issue_date > p.cutoff - INTERVAL 365 DAY AND i.issue_date <= p.cutoff), 2)
  FROM p
  UNION ALL
  SELECT 'Operations', 'on_time_delivery',
         round(100.0 * count(CASE WHEN CAST(o.delivered_ts AS DATE) <= o.promised_date THEN 1 END) / count(*), 2)
  FROM dash_demo.orders o
  JOIN p ON year(o.delivered_ts) = p.y
  WHERE o.delivered_ts IS NOT NULL
  UNION ALL
  SELECT 'Support', 'sla_met',
         round(100.0 * count(CASE WHEN NOT t.sla_breached THEN 1 END) / count(*), 2)
  FROM dash_demo.support_tickets t
  JOIN p ON year(t.opened_ts) = p.y
  UNION ALL
  SELECT 'Company', 'monthly_churn', round(avg(c.pct), 2)
  FROM (SELECT 100.0 * count(*) /
               (SELECT count(*) FROM dash_demo.subscriptions s2
                WHERE s2.start_date < months.m AND (s2.cancel_date IS NULL OR s2.cancel_date >= months.m)) AS pct
        FROM (SELECT DISTINCT date_trunc('month', s1.cancel_date) AS m
              FROM dash_demo.subscriptions s1
              JOIN p ON year(s1.cancel_date) = p.y) months
        JOIN dash_demo.subscriptions s ON date_trunc('month', s.cancel_date) = months.m
        GROUP BY months.m) c
  UNION ALL
  SELECT 'People', 'yearly_attrition',
         round(100.0 * (SELECT count(*) FROM dash_demo.employees e
                        WHERE e.termination_date >= p.cutoff - INTERVAL 365 DAY AND e.termination_date <= p.cutoff)
               / (SELECT count(*) FROM dash_demo.employees e
                  WHERE e.hire_date <= p.cutoff AND (e.termination_date IS NULL OR e.termination_date > p.cutoff)), 2)
  FROM p
),
judged AS (
  SELECT k.area AS area, k.kpi AS kpi, m.actual AS actual, k.target AS target, k.unit AS unit,
         CASE WHEN m.actual IS NULL THEN 'no reading'
              WHEN k.direction = 'higher_is_better'
                   THEN CASE WHEN m.actual >= k.target THEN 'on track' ELSE 'off target' END
              ELSE CASE WHEN m.actual <= k.target THEN 'on track' ELSE 'off target' END
         END AS status
  FROM dash_demo.kpi_targets k
  LEFT JOIN measured m ON m.area = k.area AND m.kpi = k.kpi
)
SELECT j.area AS "Area",
       replace(j.kpi, '_', ' ') AS "KPI",
       j.actual AS "Actual",
       j.target AS "Target",
       j.unit AS "Unit",
       j.status AS "Status"
FROM judged j
ORDER BY CASE WHEN j.status = 'off target' THEN 0 ELSE 1 END, j.area, j.kpi`,
    },
    { kind: 'displayConfig', widget: 'tabulator', config: { title: 'KPIs against their targets' } },
    { kind: 'place', grid: { x: 0, y: 11, w: 12, h: 3 } },

    { kind: 'publish' },
  ],
};

export default recipe;
