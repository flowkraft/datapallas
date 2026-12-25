// Dashboard Demo 02, Sales Overview, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-sales-overview',
  nn: 2,
  title: 'Sales Overview',
  steps: [
    {
      kind: 'filters',
      filters: [
        { label: 'From', id: 'dateFrom', asks: 'day', startsWith: '{dataToday:minus 1 year, startOf year}', required: false },
        { label: 'To', id: 'dateTo', asks: 'day', startsWith: '{dataToday}', required: false },
        { label: 'Country', column: 'dash_demo.geo_cities.country_code' },
        { label: 'Channel', column: 'dash_demo.orders.channel', pick: 'several' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd02-text-title',
      text: `## Sales Overview

Every month this year except August runs above the same month a year earlier, most of them by about a quarter; Smart Home, the newest category, has already all but caught Office Furniture for third place.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Revenue
    { kind: 'pickTable', key: 'w-dd02-kpi-revenue', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'order_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'country_code', operator: 'equals', value: '${country}' },
          { column: 'channel', operator: 'in', value: '${channel}' },
        ],
        summarize: [{ aggregation: 'SUM', field: 'total_amount' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['SUM("total_amount")', 'WHERE "status"'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Revenue', currency: 'EUR' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 2 } },

    // Orders
    { kind: 'pickTable', key: 'w-dd02-kpi-orders', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'order_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'country_code', operator: 'equals', value: '${country}' },
          { column: 'channel', operator: 'in', value: '${channel}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Orders' } },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 2 } },

    // Average order value
    { kind: 'pickTable', key: 'w-dd02-kpi-average-order-value', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'order_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'country_code', operator: 'equals', value: '${country}' },
          { column: 'channel', operator: 'in', value: '${channel}' },
        ],
        summarize: [{ aggregation: 'AVG', field: 'total_amount' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Average order value' } },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 2 } },

    // Customers who ordered
    { kind: 'pickTable', key: 'w-dd02-kpi-customers-who-ordered', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'order_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'country_code', operator: 'equals', value: '${country}' },
          { column: 'channel', operator: 'in', value: '${channel}' },
        ],
        summarize: [{ aggregation: 'COUNT DISTINCT', field: 'customer_id' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Customers who ordered' } },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 2 } },

    // Revenue per month
    { kind: 'pickTable', key: 'w-dd02-chart-revenue-per-month', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'order_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'country_code', operator: 'equals', value: '${country}' },
          { column: 'channel', operator: 'in', value: '${channel}' },
        ],
        summarize: [{ aggregation: 'SUM', field: 'total_amount' }],
        groupBy: [{ column: 'order_ts', by: 'month' }],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Revenue per month', numbers: [{ field: 'total_amount_sum', name: 'Revenue' }] },
    },
    { kind: 'place', grid: { x: 0, y: 3, w: 12, h: 4 } },

    // Revenue by category (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd02-chart-revenue-by-category' },
    {
      kind: 'sql',
      sql: `SELECT p.category AS category,
       ROUND(SUM(l.line_amount), 2) AS revenue
FROM dash_demo.order_lines l
JOIN dash_demo.orders o ON o.order_id = l.order_id
JOIN dash_demo.products p ON p.product_id = l.product_id
WHERE o.status <> 'cancelled'
  AND o.order_ts >= \${dateFrom}
  AND o.order_ts < \${dateTo__next_day}
  AND o.country_code = \${country}
  AND o.channel IN (\${channel})
GROUP BY p.category
ORDER BY revenue DESC`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it reads several tables together (JOIN)'] },
    { kind: 'displayConfig', widget: 'chart', config: { type: 'row' } },
    { kind: 'place', grid: { x: 0, y: 7, w: 6, h: 4 } },

    // Revenue by channel
    { kind: 'pickTable', key: 'w-dd02-chart-revenue-by-channel', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'order_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'country_code', operator: 'equals', value: '${country}' },
          { column: 'channel', operator: 'in', value: '${channel}' },
        ],
        summarize: [{ aggregation: 'SUM', field: 'total_amount' }],
        groupBy: ['channel'],
        sort: [{ column: 'total_amount_sum', direction: 'DESC' }],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Revenue by channel', type: 'row', numbers: [{ field: 'total_amount_sum', name: 'Revenue' }] },
    },
    { kind: 'place', grid: { x: 6, y: 7, w: 6, h: 4 } },

    // Revenue by country
    { kind: 'pickTable', key: 'w-dd02-map-revenue-by-country', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'order_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'country_code', operator: 'equals', value: '${country}' },
          { column: 'channel', operator: 'in', value: '${channel}' },
        ],
        summarize: [{ aggregation: 'SUM', field: 'total_amount' }],
        groupBy: ['country_code'],
        sort: [{ column: 'total_amount_sum', direction: 'DESC' }],
      },
    },
    { kind: 'displayConfig', widget: 'map', config: { title: 'Revenue by country' } },
    { kind: 'place', grid: { x: 0, y: 11, w: 6, h: 5 } },

    // Top products (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd02-table-top-products' },
    {
      kind: 'sql',
      sql: `SELECT p.name AS product,
       p.category AS category,
       SUM(l.qty) AS quantity,
       ROUND(SUM(l.line_amount), 2) AS revenue
FROM dash_demo.order_lines l
JOIN dash_demo.orders o ON o.order_id = l.order_id
JOIN dash_demo.products p ON p.product_id = l.product_id
WHERE o.status <> 'cancelled'
  AND o.order_ts >= \${dateFrom}
  AND o.order_ts < \${dateTo__next_day}
  AND o.country_code = \${country}
  AND o.channel IN (\${channel})
GROUP BY p.name, p.category
ORDER BY revenue DESC
LIMIT 20`,
    },
    { kind: 'visualizeAs', widget: 'tabulator' },
    { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Top products', pageSize: 10 } },
    { kind: 'place', grid: { x: 6, y: 11, w: 6, h: 5 } },

    { kind: 'publish' },
  ],
};

export default recipe;
