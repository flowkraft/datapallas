// Dashboard Demo 04, Sales Channels, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-sales-channels',
  nn: 4,
  title: 'Sales Channels',
  steps: [
    { kind: 'settings', settings: { currency: 'EUR' } },
    { kind: 'filters', filters: [{ label: 'Include returns', id: 'includeReturns', asks: 'yesno' }] },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd04-text-title',
      text: `## Sales Channels

The mobile app has grown from about 14% to about 28% of orders since 2024 while the marketplace has shrunk from 19% to 12%. Marketplace orders come back about twice as often as web orders (10.7% against 5.6%), and Smart Home sells mostly through the app.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Revenue mix by channel
    { kind: 'pickTable', key: 'w-dd04-chart-revenue-mix-by-channel', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'status', operator: 'not_equals', value: 'returned', onlyWhile: { filter: 'includeReturns', is: 'off' } },
        ],
        summarize: [{ aggregation: 'SUM', field: 'total_amount' }],
        groupBy: ['channel'],
        sort: [{ column: 'total_amount_sum', direction: 'DESC' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['SUM("total_amount")', 'WHERE "status"', 'GROUP BY "channel"'] },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Revenue mix by channel', type: 'pie' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 6, h: 4 } },

    // Average order value per channel
    { kind: 'pickTable', key: 'w-dd04-chart-average-order-value-per-channel', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'status', operator: 'not_equals', value: 'returned', onlyWhile: { filter: 'includeReturns', is: 'off' } },
        ],
        summarize: [{ aggregation: 'AVG', field: 'total_amount' }],
        groupBy: ['channel'],
        sort: [{ column: 'total_amount_avg', direction: 'DESC' }],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Average order value per channel', numbers: [{ field: 'total_amount_avg', name: 'Average order' }] },
    },
    { kind: 'place', grid: { x: 6, y: 1, w: 6, h: 4 } },

    // Channel share of orders per month
    { kind: 'pickTable', key: 'w-dd04-chart-channel-share-per-month', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'status', operator: 'not_equals', value: 'cancelled' },
          { column: 'status', operator: 'not_equals', value: 'returned', onlyWhile: { filter: 'includeReturns', is: 'off' } },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: [{ column: 'order_ts', by: 'month' }, 'channel'],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Channel share of orders per month', type: 'area', stacked: 'percent' } },
    { kind: 'place', grid: { x: 0, y: 5, w: 12, h: 4 } },

    // Revenue from channel to category
    { kind: 'pickTable', key: 'w-dd04-sankey-channel-to-category', table: 'dash_demo.order_lines' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'order.status', operator: 'not_equals', value: 'cancelled' },
          { column: 'order.status', operator: 'not_equals', value: 'returned', onlyWhile: { filter: 'includeReturns', is: 'off' } },
        ],
        summarize: [{ aggregation: 'SUM', field: 'line_amount' }],
        groupBy: ['order.channel', 'product.category'],
        sort: [{ column: 'line_amount_sum', direction: 'DESC' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['LEFT JOIN "dash_demo"."orders"', 'LEFT JOIN "dash_demo"."products"'] },
    { kind: 'visualizeAs', widget: 'sankey' },
    { kind: 'displayConfig', widget: 'sankey', config: { title: 'Revenue from channel to category' } },
    { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 5 } },

    { kind: 'publish' },
  ],
};

export default recipe;
