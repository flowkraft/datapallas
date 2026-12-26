// Dashboard Demo 02, Sales Overview, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-sales-overview',
  nn: 2,
  title: 'Sales Overview',
  steps: [
    { kind: 'settings', settings: { currency: 'EUR' } },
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
        ],
        summarize: [{ aggregation: 'SUM', field: 'total_amount' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['SUM("total_amount")', '"status" <>'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Revenue' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 2 } },

    // Orders: the same tile once more, with another number
    { kind: 'duplicate', key: 'w-dd02-kpi-orders', of: 'Revenue' },
    { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Orders' } },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 2 } },

    // Average order value
    { kind: 'duplicate', key: 'w-dd02-kpi-average-order-value', of: 'Orders' },
    { kind: 'visualQuery', query: { summarize: [{ aggregation: 'AVG', field: 'total_amount' }] } },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Average order value' } },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 2 } },

    // Customers who ordered
    { kind: 'duplicate', key: 'w-dd02-kpi-customers-who-ordered', of: 'Average order value' },
    { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT DISTINCT', field: 'customer_id' }] } },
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

    // Revenue by category
    { kind: 'pickTable', key: 'w-dd02-chart-revenue-by-category', table: 'dash_demo.order_lines' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'order.status', operator: 'not_equals', value: 'cancelled' },
          { column: 'order.order_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
        ],
        summarize: [{ aggregation: 'SUM', field: 'line_amount' }],
        groupBy: ['product.category'],
        sort: [{ column: 'line_amount_sum', direction: 'DESC' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['LEFT JOIN "dash_demo"."products"'] },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Revenue by category', type: 'row', numbers: [{ field: 'line_amount_sum', name: 'Revenue' }] },
    },
    { kind: 'place', grid: { x: 0, y: 7, w: 6, h: 4 } },

    // Revenue by channel
    { kind: 'pickTable', key: 'w-dd02-chart-revenue-by-channel', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'order_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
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
        ],
        summarize: [{ aggregation: 'SUM', field: 'total_amount' }],
        groupBy: ['country_code'],
        sort: [{ column: 'total_amount_sum', direction: 'DESC' }],
      },
    },
    { kind: 'displayConfig', widget: 'map', config: { title: 'Revenue by country' } },
    { kind: 'place', grid: { x: 0, y: 11, w: 6, h: 5 } },

    // Top products
    { kind: 'pickTable', key: 'w-dd02-table-top-products', table: 'dash_demo.order_lines' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'order.status', operator: 'not_equals', value: 'cancelled' },
          { column: 'order.order_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
        ],
        summarize: [{ aggregation: 'SUM', field: 'qty' }, { aggregation: 'SUM', field: 'line_amount' }],
        groupBy: ['product.name', 'product.category'],
        sort: [{ column: 'line_amount_sum', direction: 'DESC' }],
        limit: 20,
      },
    },
    { kind: 'visualizeAs', widget: 'tabulator' },
    {
      kind: 'displayConfig',
      widget: 'tabulator',
      config: {
        title: 'Top products',
        pageSize: 10,
        columns: { product_name: { title: 'Product' }, product_category: { title: 'Category' }, qty_sum: { title: 'Quantity' }, line_amount_sum: { title: 'Revenue' } },
      },
    },
    { kind: 'place', grid: { x: 6, y: 11, w: 6, h: 5 } },

    { kind: 'publish' },
  ],
};

export default recipe;
