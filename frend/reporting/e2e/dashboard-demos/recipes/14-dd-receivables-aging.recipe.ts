// Dashboard Demo 14, Receivables Aging & Collections, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-receivables-aging',
  nn: 14,
  title: 'Receivables Aging & Collections',
  steps: [
    { kind: 'settings', settings: { currency: 'EUR' } },
    {
      kind: 'filters',
      filters: [
        { label: 'Minimum amount', id: 'minAmount', asks: 'number', required: true, startsWith: 0 },
        {
          label: 'Account manager',
          id: 'accountManagerId',
          asks: 'list',
          values: 'integer',
          choices: `SELECT e.employee_id, e.name
FROM dash_demo.employees e
WHERE EXISTS (SELECT 1 FROM dash_demo.customers c WHERE c.account_manager_id = e.employee_id)
ORDER BY e.name`,
        },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd14-text-title',
      text: `## Receivables Aging & Collections

Helix Retail Group owes 170,829.65 past 90 days - four invoices, and the whole of the 90+ bucket; DSO averages 50.3 days over 2026 against 43.4 in 2025.

The call list is read from the top: how bad it is and which way it is going, then how old the debt is and in which segment, then the customers to call and their invoices. Raise **Minimum amount** to leave only the arrears worth a call, and pick an account manager to work one book at a time. DSO is a company number and does not follow either filter.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Overdue 90+ days (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd14-kpi-overdue-90-plus', table: 'dash_demo.invoices' },
    {
      kind: 'sql',
      sql: `SELECT round(coalesce(sum(i.amount + i.tax_amount), 0), 2) AS overdue_90_plus
FROM dash_demo.invoices i
JOIN dash_demo.customers c ON c.customer_id = i.customer_id
WHERE i.status IN ('open', 'overdue', 'partially_paid')
  AND i.amount + i.tax_amount >= \${minAmount}
  AND c.account_manager_id = \${accountManagerId}
  AND i.due_date < (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 90 DAY`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it asks another query inside it'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Overdue 90+ days', format: 'currency' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 3 } },

    // Current, not overdue (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd14-gauge-current-not-overdue', table: 'dash_demo.invoices' },
    {
      kind: 'sql',
      sql: `SELECT round(sum(CASE WHEN i.due_date >= (SELECT a.as_of FROM dash_demo.as_of a)
                      THEN i.amount + i.tax_amount ELSE 0 END)
             / sum(i.amount + i.tax_amount), 4) AS current_not_overdue
FROM dash_demo.invoices i
JOIN dash_demo.customers c ON c.customer_id = i.customer_id
WHERE i.status IN ('open', 'overdue', 'partially_paid')
  AND i.amount + i.tax_amount >= \${minAmount}
  AND c.account_manager_id = \${accountManagerId}`,
    },
    { kind: 'visualizeAs', widget: 'gauge' },
    { kind: 'displayConfig', widget: 'gauge', config: { title: 'Current, not overdue', bands: [0.8, 0.9] } },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 3 } },

    // DSO per month, days (SQL: what was open at the end of each month)
    { kind: 'pickTable', key: 'w-dd14-trend-dso', table: 'dash_demo.invoices' },
    {
      kind: 'sql',
      sql: `WITH months AS (
  SELECT CAST(date_trunc('month', (SELECT a.as_of FROM dash_demo.as_of a))
              - to_months(CAST(s.i AS INTEGER)) AS DATE) AS month
  FROM generate_series(0, 23) AS s(i)
),
month_end AS (
  SELECT month,
         CAST(least(month + to_months(1) - to_days(1),
                    (SELECT a.as_of FROM dash_demo.as_of a)) AS DATE) AS read_at
  FROM months
)
SELECT m.month AS month,
       round(365.0
             * (SELECT sum(i.amount + i.tax_amount) FROM dash_demo.invoices i
                WHERE i.issue_date <= m.read_at
                  AND (i.last_paid_date IS NULL OR i.last_paid_date > m.read_at))
             / (SELECT sum(i.amount + i.tax_amount) FROM dash_demo.invoices i
                WHERE i.issue_date > m.read_at - to_days(365)
                  AND i.issue_date <= m.read_at), 2) AS dso_days
FROM month_end m
ORDER BY m.month`,
    },
    { kind: 'visualizeAs', widget: 'trend' },
    { kind: 'displayConfig', widget: 'trend', config: { title: 'DSO per month, days' } },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 3 } },

    // Customers overdue (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd14-kpi-customers-overdue', table: 'dash_demo.invoices' },
    {
      kind: 'sql',
      sql: `SELECT count(DISTINCT i.customer_id) AS customers_overdue
FROM dash_demo.invoices i
JOIN dash_demo.customers c ON c.customer_id = i.customer_id
WHERE i.status IN ('open', 'overdue', 'partially_paid')
  AND i.amount + i.tax_amount >= \${minAmount}
  AND c.account_manager_id = \${accountManagerId}
  AND i.due_date < (SELECT a.as_of FROM dash_demo.as_of a)`,
    },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 3 } },

    // Aging buckets: current, 1-30, 31-60, 61-90, 90+ (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd14-chart-aging-buckets', table: 'dash_demo.invoices' },
    {
      kind: 'sql',
      sql: `WITH aged AS (
  SELECT CASE WHEN i.due_date >= (SELECT a.as_of FROM dash_demo.as_of a) THEN 0
              WHEN i.due_date >= (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 30 DAY THEN 1
              WHEN i.due_date >= (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 60 DAY THEN 2
              WHEN i.due_date >= (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 90 DAY THEN 3
              ELSE 4 END AS ord,
         c.segment AS segment,
         i.amount + i.tax_amount AS owed
  FROM dash_demo.invoices i
  JOIN dash_demo.customers c ON c.customer_id = i.customer_id
  WHERE i.status IN ('open', 'overdue', 'partially_paid')
    AND i.amount + i.tax_amount >= \${minAmount}
    AND c.account_manager_id = \${accountManagerId}
)
SELECT CASE ord WHEN 0 THEN 'Current' WHEN 1 THEN '1-30 days' WHEN 2 THEN '31-60 days'
         WHEN 3 THEN '61-90 days' ELSE '90+ days' END AS bucket,
       round(sum(owed), 2) AS owed,
       count(*) AS invoices
FROM aged
GROUP BY ord
ORDER BY ord`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Aging buckets: current, 1-30, 31-60, 61-90, 90+', type: 'bar', numbers: [{ field: 'owed' }] },
    },
    { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 4 } },

    // Aging by segment (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd14-chart-aging-by-segment', table: 'dash_demo.invoices' },
    {
      kind: 'sql',
      sql: `WITH aged AS (
  SELECT CASE WHEN i.due_date >= (SELECT a.as_of FROM dash_demo.as_of a) THEN 0
              WHEN i.due_date >= (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 30 DAY THEN 1
              WHEN i.due_date >= (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 60 DAY THEN 2
              WHEN i.due_date >= (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 90 DAY THEN 3
              ELSE 4 END AS ord,
         c.segment AS segment,
         i.amount + i.tax_amount AS owed
  FROM dash_demo.invoices i
  JOIN dash_demo.customers c ON c.customer_id = i.customer_id
  WHERE i.status IN ('open', 'overdue', 'partially_paid')
    AND i.amount + i.tax_amount >= \${minAmount}
    AND c.account_manager_id = \${accountManagerId}
)
SELECT CASE ord WHEN 0 THEN 'Current' WHEN 1 THEN '1-30 days' WHEN 2 THEN '31-60 days'
         WHEN 3 THEN '61-90 days' ELSE '90+ days' END AS bucket,
       segment AS segment,
       round(sum(owed), 2) AS owed
FROM aged
GROUP BY ord, segment
ORDER BY ord, segment`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Aging by segment' } },
    { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 4 } },

    // Top 10 overdue customers (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd14-chart-top-10-overdue-customers', table: 'dash_demo.invoices' },
    {
      kind: 'sql',
      sql: `SELECT c.name AS customer,
       round(sum(i.amount + i.tax_amount), 2) AS owed
FROM dash_demo.invoices i
JOIN dash_demo.customers c ON c.customer_id = i.customer_id
WHERE i.status IN ('open', 'overdue', 'partially_paid')
  AND i.amount + i.tax_amount >= \${minAmount}
  AND c.account_manager_id = \${accountManagerId}
  AND i.due_date < (SELECT a.as_of FROM dash_demo.as_of a)
GROUP BY c.name
ORDER BY owed DESC
LIMIT 10`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Top 10 overdue customers' } },
    { kind: 'place', grid: { x: 0, y: 8, w: 5, h: 4 } },

    // Overdue invoices (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd14-table-overdue-invoices', table: 'dash_demo.invoices' },
    {
      kind: 'sql',
      sql: `SELECT i.invoice_no AS invoice_no,
       c.name AS customer,
       i.issue_date AS issued,
       i.due_date AS due,
       CAST((SELECT a.as_of FROM dash_demo.as_of a) - i.due_date AS INTEGER) AS days_overdue,
       round(i.amount + i.tax_amount, 2) AS owed,
       i.status AS status
FROM dash_demo.invoices i
JOIN dash_demo.customers c ON c.customer_id = i.customer_id
WHERE i.status IN ('open', 'overdue', 'partially_paid')
  AND i.amount + i.tax_amount >= \${minAmount}
  AND c.account_manager_id = \${accountManagerId}
  AND i.due_date < (SELECT a.as_of FROM dash_demo.as_of a)
ORDER BY days_overdue DESC`,
    },
    {
      kind: 'displayConfig',
      widget: 'tabulator',
      config: { title: 'Overdue invoices', pageSize: 12, columns: { invoice_no: { title: 'Invoice' } } },
    },
    { kind: 'place', grid: { x: 5, y: 8, w: 7, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
