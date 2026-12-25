// Dashboard Demo 11, Customer 360 (low-code): the low-code twin of 11-dd-customer-360.recipe.ts, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-customer-360-low-code',
  nn: 11,
  title: 'Customer 360 (low-code)',
  steps: [
    {
      kind: 'filters',
      filters: [{ label: 'Customer', id: 'customerId', column: 'dash_demo.customers.customer_id', required: true, startsWith: 1017 }],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd11-text-title',
      text: `## Customer 360

Helix Retail Group has bought 1.6M over 31 months and pays on time 136 times out of 140 - but four invoices are overdue, the oldest of them 985 days past due.

One record, read across departments: the profile and what is open at the top, how the relationship is going in the middle, and at the bottom the two lists the call will touch.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Customer profile (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd11-detail-customer-profile' },
    {
      kind: 'sql',
      sql: `SELECT c.name AS customer,
       c.company_name AS company,
       c.customer_type AS type,
       c.segment AS segment,
       c.acquisition_channel AS acquired_through,
       c.signup_date AS customer_since,
       (SELECT count(*) FROM dash_demo.orders o WHERE o.customer_id = c.customer_id) AS orders,
       g.city AS city,
       g.country AS country,
       c.payment_terms_days AS payment_terms_days,
       c.credit_limit AS credit_limit,
       e.name AS account_manager
FROM dash_demo.customers c
JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
LEFT JOIN dash_demo.employees e ON e.employee_id = c.account_manager_id
WHERE c.customer_id = \${customerId}`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it asks another query inside it'] },
    { kind: 'visualizeAs', widget: 'detail' },
    {
      kind: 'displayConfig',
      widget: 'detail',
      config: {
        title: 'Customer profile',
        columns: {
          credit_limit: { title: 'Credit limit', format: 'currency', currency: 'EUR', decimals: 0 },
          payment_terms_days: { title: 'Payment terms (days)' },
        },
      },
    },
    { kind: 'place', grid: { x: 0, y: 1, w: 4, h: 4 } },

    // Lifetime revenue
    { kind: 'pickTable', key: 'w-dd11-kpi-lifetime-revenue', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'customer_id', operator: 'equals', value: '${customerId}' },
        ],
        summarize: [{ aggregation: 'SUM', field: 'total_amount' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['SUM("total_amount")', 'WHERE "status"'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Lifetime revenue' } },
    { kind: 'place', grid: { x: 4, y: 1, w: 4, h: 2 } },

    // Open invoices
    { kind: 'pickTable', key: 'w-dd11-kpi-open-invoices', table: 'dash_demo.invoices' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'in', value: 'open, overdue, partially_paid' },
          { column: 'customer_id', operator: 'equals', value: '${customerId}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Open invoices' } },
    { kind: 'place', grid: { x: 8, y: 1, w: 4, h: 2 } },

    // Tickets not closed
    { kind: 'pickTable', key: 'w-dd11-kpi-tickets-not-closed', table: 'dash_demo.support_tickets' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'closed' },
          { column: 'customer_id', operator: 'equals', value: '${customerId}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Tickets not closed' } },
    { kind: 'place', grid: { x: 4, y: 3, w: 4, h: 2 } },

    // Care plan MRR (SQL: a zero for a customer without one)
    { kind: 'startQuery', key: 'w-dd11-kpi-care-plan-mrr' },
    {
      kind: 'sql',
      sql: `SELECT round(coalesce(sum(mrr), 0), 2) AS care_plan_mrr
FROM dash_demo.subscriptions
WHERE cancel_date IS NULL
  AND customer_id = \${customerId}`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Care plan MRR' } },
    { kind: 'place', grid: { x: 8, y: 3, w: 4, h: 2 } },

    // Orders per month
    { kind: 'pickTable', key: 'w-dd11-chart-orders-per-month', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'customer_id', operator: 'equals', value: '${customerId}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }, { aggregation: 'SUM', field: 'total_amount' }],
        groupBy: [{ column: 'order_ts', by: 'month' }],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Orders per month',
        type: 'combo',
        numbers: [{ field: 'count', name: 'Orders' }, { field: 'total_amount_sum', name: 'Revenue', onRight: true }],
      },
    },
    { kind: 'place', grid: { x: 0, y: 5, w: 8, h: 4 } },

    // Spend by category (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd11-chart-spend-by-category' },
    {
      kind: 'sql',
      sql: `SELECT p.category AS category,
       round(sum(l.line_amount), 2) AS spend
FROM dash_demo.order_lines l
JOIN dash_demo.orders o ON o.order_id = l.order_id
JOIN dash_demo.products p ON p.product_id = l.product_id
WHERE o.status <> 'cancelled'
  AND o.customer_id = \${customerId}
GROUP BY 1
ORDER BY spend DESC`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { type: 'doughnut' } },
    { kind: 'place', grid: { x: 8, y: 5, w: 4, h: 4 } },

    // Last 20 orders
    { kind: 'pickTable', key: 'w-dd11-table-last-20-orders', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'customer_id', operator: 'equals', value: '${customerId}' }],
        sort: [{ column: 'order_ts', direction: 'DESC' }],
        limit: 20,
        columns: ['order_id', 'order_ts', 'channel', 'status', 'total_amount', 'carrier', 'promised_date', 'delivered_ts'],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'tabulator',
      config: {
        title: 'Last 20 orders',
        columns: {
          order_ts: { title: 'Ordered', format: 'day' },
          total_amount: { title: 'Total' },
          promised_date: { title: 'Promised' },
          delivered_ts: { title: 'Delivered', format: 'day' },
        },
      },
    },
    { kind: 'place', grid: { x: 0, y: 9, w: 6, h: 4 } },

    // Support tickets
    { kind: 'pickTable', key: 'w-dd11-table-tickets', table: 'dash_demo.support_tickets' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'customer_id', operator: 'equals', value: '${customerId}' }],
        sort: [{ column: 'opened_ts', direction: 'DESC' }],
        columns: ['ticket_id', 'opened_ts', 'channel', 'category', 'priority', 'status', 'sla_breached', 'csat_score'],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'tabulator',
      config: { title: 'Support tickets', columns: { opened_ts: { title: 'Opened', format: 'day' }, csat_score: { title: 'CSAT' } } },
    },
    { kind: 'place', grid: { x: 6, y: 9, w: 6, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
