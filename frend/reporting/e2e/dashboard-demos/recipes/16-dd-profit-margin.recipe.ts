// Dashboard Demo 16, Profit & Margin, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-profit-margin',
  nn: 16,
  title: 'Profit & Margin',
  steps: [
    { kind: 'settings', settings: { currency: 'EUR' } },
    {
      kind: 'filters',
      filters: [
        { label: 'From', id: 'dateFrom', asks: 'day', startsWith: '{dataToday:minus 7 quarters, startOf quarter}', required: true },
        { label: 'To', id: 'dateTo', asks: 'day', startsWith: '{dataToday}', required: true },
        { label: 'Category', column: 'dash_demo.products.category' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd16-text-title',
      text: `## Profit & Margin

Q4 discounting costs about six points of margin every year: the discount rate runs near 6% for three quarters and 14.5% in Q4, and margin falls from 33.49% to 27.94% in 2024 and from 35.35% to 29.03% in 2025 - every category gives ground, Laptops most of all.

The board pack, in reading order: what the margin is, what it left and how much of it was given away; then margin against revenue month by month, on a second axis, so the Q4 dips show themselves; then where the money goes between the price on the label and the profit, and which categories dip in Q4. The period is the board's - the last eight quarters, so both Q4s are on the page - and **category** isolates the one the board asks about.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Gross margin %
    { kind: 'pickCube', key: 'w-dd16-kpi-gross-margin', cubeId: 'dd-sales' },
    {
      kind: 'cubeFields',
      cube: {
        dimensions: [],
        measures: ['MarginPct'],
        follows: [
          { member: 'OrderedAt', operator: 'between', filter: 'dateFrom', filterTo: 'dateTo' },
          { member: 'Category', operator: 'equals', filter: 'category' },
        ],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Gross margin %' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 4, h: 2 } },

    // Gross profit
    { kind: 'pickCube', key: 'w-dd16-kpi-gross-profit', cubeId: 'dd-sales' },
    {
      kind: 'cubeFields',
      cube: {
        dimensions: [],
        measures: ['GrossProfit'],
        follows: [
          { member: 'OrderedAt', operator: 'between', filter: 'dateFrom', filterTo: 'dateTo' },
          { member: 'Category', operator: 'equals', filter: 'category' },
        ],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Gross profit' } },
    { kind: 'place', grid: { x: 4, y: 1, w: 4, h: 2 } },

    // Discounts given (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd16-kpi-discounts-given' },
    {
      kind: 'sql',
      sql: `SELECT round(sum(l.qty * l.unit_price * l.discount_pct / 100.0), 2) AS discounts_given
FROM dash_demo.order_lines l
JOIN dash_demo.orders o ON o.order_id = l.order_id
JOIN dash_demo.products p ON p.product_id = l.product_id
WHERE o.status <> 'cancelled'
  AND o.order_ts >= \${dateFrom}
  AND o.order_ts < \${dateTo__next_day}
  AND p.category = \${category}`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it reads several tables together (JOIN)'] },
    { kind: 'place', grid: { x: 8, y: 1, w: 4, h: 2 } },

    // Revenue and margin % per month (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd16-chart-revenue-and-margin-per-month' },
    {
      kind: 'sql',
      sql: `SELECT strftime(date_trunc('month', o.order_ts), '%Y-%m') AS month,
       round(sum(l.line_amount), 2) AS revenue,
       round(100.0 * sum(l.line_amount - l.line_cost) / sum(l.line_amount), 2) AS margin_pct
FROM dash_demo.order_lines l
JOIN dash_demo.orders o ON o.order_id = l.order_id
JOIN dash_demo.products p ON p.product_id = l.product_id
WHERE o.status <> 'cancelled'
  AND o.order_ts >= \${dateFrom}
  AND o.order_ts < \${dateTo__next_day}
  AND p.category = \${category}
GROUP BY month
ORDER BY month`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { type: 'combo' } },
    { kind: 'place', grid: { x: 0, y: 3, w: 12, h: 4 } },

    // From list price to gross profit: discounts and cost of goods (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd16-chart-waterfall-list-price-to-gross-profit' },
    {
      kind: 'sql',
      sql: `WITH scope AS (
  SELECT l.qty * l.unit_price AS list_amount,
         l.qty * l.unit_price * l.discount_pct / 100.0 AS discount_amount,
         l.line_amount AS revenue,
         l.line_cost AS cost
  FROM dash_demo.order_lines l
  JOIN dash_demo.orders o ON o.order_id = l.order_id
  JOIN dash_demo.products p ON p.product_id = l.product_id
  WHERE o.status <> 'cancelled'
    AND o.order_ts >= \${dateFrom}
    AND o.order_ts < \${dateTo__next_day}
    AND p.category = \${category}
)
SELECT 1 AS ord, 'Revenue at list price' AS step, round(sum(list_amount), 2) AS amount FROM scope
UNION ALL SELECT 2, 'Discounts', -round(sum(discount_amount), 2) FROM scope
UNION ALL SELECT 3, 'Cost of goods sold', -round(sum(cost), 2) FROM scope
ORDER BY ord`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'From list price to gross profit: discounts and cost of goods', type: 'waterfall', numbers: [{ field: 'amount' }] },
    },
    { kind: 'place', grid: { x: 0, y: 7, w: 6, h: 5 } },

    // Margin by category and quarter
    { kind: 'pickCube', key: 'w-dd16-pivot-margin-by-category-quarter', cubeId: 'dd-sales' },
    {
      kind: 'cubeFields',
      cube: {
        dimensions: ['Category', 'OrderedAt'],
        measures: ['MarginPct'],
        granularities: { OrderedAt: 'quarter' },
        follows: [
          { member: 'OrderedAt', operator: 'between', filter: 'dateFrom', filterTo: 'dateTo' },
          { member: 'Category', operator: 'equals', filter: 'category' },
        ],
      },
    },
    { kind: 'visualizeAs', widget: 'pivot' },
    {
      kind: 'displayConfig',
      widget: 'pivot',
      config: { title: 'Margin by category and quarter', rows: ['Category'], cols: ['OrderedAt'], values: ['MarginPct'], heat: 'heatmap' },
    },
    { kind: 'place', grid: { x: 6, y: 7, w: 6, h: 5 } },

    { kind: 'publish' },
  ],
};

export default recipe;
