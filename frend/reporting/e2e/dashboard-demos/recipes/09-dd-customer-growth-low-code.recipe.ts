// Dashboard Demo 09, Customer Base & Growth (low-code): the low-code twin of 09-dd-customer-growth.recipe.ts, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-customer-growth-low-code',
  nn: 9,
  title: 'Customer Base & Growth (low-code)',
  steps: [
    {
      kind: 'filters',
      filters: [
        { label: 'Segment', column: 'dash_demo.customers.segment', pick: 'buttons' },
        { label: 'Acquisition channel', id: 'acquisitionChannel', column: 'dash_demo.customers.acquisition_channel', pick: 'several' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd09-text-title',
      text: `## Customer Base & Growth

Referral signups more than doubled after the loyalty programme of March 2025, from about 13 a month to about 29.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Customers
    { kind: 'pickTable', key: 'w-dd09-kpi-customers', table: 'dash_demo.customers' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'segment', operator: 'equals', value: '${segment}' },
          { column: 'acquisition_channel', operator: 'in', value: '${acquisitionChannel}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['COUNT(*)', 'WHERE "segment"'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Customers' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 3 } },

    // New in the last 30 days
    { kind: 'pickTable', key: 'w-dd09-kpi-new-in-30-days', table: 'dash_demo.customers' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'segment', operator: 'equals', value: '${segment}' },
          { column: 'acquisition_channel', operator: 'in', value: '${acquisitionChannel}' },
          { column: 'signup_date', operator: 'last_n_days', value: '30' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'New in the last 30 days' } },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 3 } },

    // New customers per month
    { kind: 'pickTable', key: 'w-dd09-trend-new-customers-per-month', table: 'dash_demo.customers' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'segment', operator: 'equals', value: '${segment}' },
          { column: 'acquisition_channel', operator: 'in', value: '${acquisitionChannel}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: [{ column: 'signup_date', by: 'month' }],
      },
    },
    { kind: 'visualizeAs', widget: 'trend' },
    { kind: 'displayConfig', widget: 'trend', config: { title: 'New customers per month' } },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 3 } },

    // Repeat buyers (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd09-kpi-repeat-buyers' },
    {
      kind: 'sql',
      sql: `SELECT round(1.0 * count(CASE WHEN b.orders > 1 THEN 1 END) / count(*), 4) AS repeat_buyer_pct
FROM (SELECT (SELECT count(*) FROM dash_demo.orders o
              WHERE o.customer_id = c.customer_id
                AND o.status <> 'cancelled') AS orders
      FROM dash_demo.customers c
      WHERE true
        AND c.segment = \${segment}
        AND c.acquisition_channel IN (\${acquisitionChannel})
     ) b`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it reads from a query inside it'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Repeat buyers' } },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 3 } },

    // New customers per month by channel
    { kind: 'pickTable', key: 'w-dd09-chart-new-customers-per-month-by-channel', table: 'dash_demo.customers' },
    {
      kind: 'visualQuery',
      query: {
        computed: [
          {
            name: 'channel',
            formula: 'IF(acquisition_channel = \'partner\' OR acquisition_channel = \'email\', \'Other\', acquisition_channel)',
          },
        ],
        filters: [
          { column: 'segment', operator: 'equals', value: '${segment}' },
          { column: 'acquisition_channel', operator: 'in', value: '${acquisitionChannel}' },
          { column: 'signup_date', operator: 'greater_or_equal', value: '2024-01-01' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: [{ column: 'signup_date', by: 'month' }, 'channel'],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'New customers per month by channel' } },
    { kind: 'place', grid: { x: 0, y: 4, w: 8, h: 4 } },

    // Segment mix
    { kind: 'pickTable', key: 'w-dd09-chart-segment-mix', table: 'dash_demo.customers' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'segment', operator: 'equals', value: '${segment}' },
          { column: 'acquisition_channel', operator: 'in', value: '${acquisitionChannel}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: ['segment'],
        sort: [{ column: 'count', direction: 'DESC' }],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Segment mix', type: 'doughnut' } },
    { kind: 'place', grid: { x: 8, y: 4, w: 4, h: 4 } },

    // Customers by country
    { kind: 'pickTable', key: 'w-dd09-map-customers-by-country', table: 'dash_demo.customers' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'segment', operator: 'equals', value: '${segment}' },
          { column: 'acquisition_channel', operator: 'in', value: '${acquisitionChannel}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: ['country_code'],
        sort: [{ column: 'count', direction: 'DESC' }],
      },
    },
    { kind: 'displayConfig', widget: 'map', config: { title: 'Customers by country' } },
    { kind: 'place', grid: { x: 0, y: 8, w: 6, h: 5 } },

    // Customers by lifetime orders (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd09-chart-customers-by-lifetime-orders' },
    {
      kind: 'sql',
      sql: `SELECT b.bucket AS lifetime_orders,
       count(*) AS customers
FROM (SELECT CASE WHEN n.orders = 0 THEN 'none'
                  WHEN n.orders = 1 THEN '1'
                  WHEN n.orders <= 3 THEN '2-3'
                  WHEN n.orders <= 5 THEN '4-5'
                  WHEN n.orders <= 9 THEN '6-9'
                  ELSE '10 or more' END AS bucket,
             CASE WHEN n.orders = 0 THEN 0
                  WHEN n.orders = 1 THEN 1
                  WHEN n.orders <= 3 THEN 2
                  WHEN n.orders <= 5 THEN 3
                  WHEN n.orders <= 9 THEN 4
                  ELSE 5 END AS sort_key
      FROM (SELECT (SELECT count(*) FROM dash_demo.orders o
                    WHERE o.customer_id = c.customer_id
                      AND o.status <> 'cancelled') AS orders
            FROM dash_demo.customers c
            WHERE true
              AND c.segment = \${segment}
              AND c.acquisition_channel IN (\${acquisitionChannel})
           ) n
     ) b
GROUP BY 1, b.sort_key
ORDER BY b.sort_key`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Customers by lifetime orders', type: 'bar' } },
    { kind: 'place', grid: { x: 6, y: 8, w: 6, h: 5 } },

    // Newest customers (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd09-table-newest-customers' },
    {
      kind: 'sql',
      sql: `SELECT c.name AS customer,
       c.segment AS segment,
       c.acquisition_channel AS acquisition_channel,
       g.country AS country,
       c.signup_date AS signup_date,
       (SELECT round(o.total_amount, 2) FROM dash_demo.orders o
        WHERE o.customer_id = c.customer_id
          AND o.status <> 'cancelled'
        ORDER BY o.order_ts
        LIMIT 1) AS first_order_value
FROM dash_demo.customers c
JOIN dash_demo.geo_cities g ON g.city_id = c.city_id
WHERE true
  AND c.segment = \${segment}
  AND c.acquisition_channel IN (\${acquisitionChannel})
ORDER BY c.signup_date DESC
LIMIT 200`,
    },
    { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Newest customers', pageSize: 10 } },
    { kind: 'place', grid: { x: 0, y: 13, w: 12, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
