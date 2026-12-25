// Dashboard Demo 20, Fulfillment & Delivery, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-fulfillment',
  nn: 20,
  title: 'Fulfillment & Delivery',
  steps: [
    {
      kind: 'filters',
      filters: [
        { label: 'From', id: 'dateFrom', asks: 'day', startsWith: '{dataToday:minus 90 days}', required: true },
        { label: 'To', id: 'dateTo', asks: 'day', startsWith: '{dataToday}', required: true },
        { label: 'Carrier', column: 'dash_demo.orders.carrier', pick: 'several' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd20-text-title',
      text: `## Fulfillment & Delivery

Lateness is a carrier, not a country: SwiftPost is late 12.3% of the time against 4.28% for the other two over every delivery on the books - 12.38% against 4.25% and 3.05% in the last 90 days - and it is the worse carrier in all 18 countries where it delivers at least 60 parcels a year, from 7.56% in the Netherlands to 20% in Sweden. When it is late the parcel arrives 3.51 days late, against about a day and a half for the others, which is why its delivery-days box has the long tail.

Are we on time and which way it is going, then whether it is one carrier and how late its parcels are, then the map and the list: the map is flat when lateness is not a country problem, and the list is what to chase. **A country with fewer than 60 deliveries in the window has no rate and stays uncoloured** - one late parcel in three is not a fact. The window defaults to the last 90 days, the carrier review period.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // On-time delivery
    { kind: 'pickTable', key: 'w-dd20-gauge-on-time-delivery', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'on_time', formula: 'IF(DAYS(promised_date, delivered_ts) <= 0, 1, 0)' }],
        filters: [
          { column: 'delivered_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'carrier', operator: 'in', value: '${carrier}' },
        ],
        summarize: [{ aggregation: 'AVG', field: 'on_time' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['AS "on_time_avg"', 'WHERE "delivered_ts"'] },
    { kind: 'visualizeAs', widget: 'gauge' },
    {
      kind: 'displayConfig',
      widget: 'gauge',
      config: { title: 'On-time delivery', format: 'percent', min: 0.8, max: 1, bands: [0.9, 0.95] },
    },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 3 } },

    // Average days to deliver
    { kind: 'pickTable', key: 'w-dd20-kpi-average-days-to-deliver', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'days_to_deliver', formula: 'DAYS(order_ts, delivered_ts)' }],
        filters: [
          { column: 'delivered_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'carrier', operator: 'in', value: '${carrier}' },
        ],
        summarize: [{ aggregation: 'AVG', field: 'days_to_deliver' }],
      },
    },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 3 } },

    // Late orders
    { kind: 'pickTable', key: 'w-dd20-kpi-late-orders', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'days_late', formula: 'DAYS(promised_date, delivered_ts)' }],
        filters: [
          { column: 'delivered_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'carrier', operator: 'in', value: '${carrier}' },
          { column: 'days_late', operator: 'greater_than', value: '0' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Late orders' } },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 3 } },

    // On-time % per week
    { kind: 'pickTable', key: 'w-dd20-trend-on-time-per-week', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'on_time', formula: 'IF(DAYS(promised_date, delivered_ts) <= 0, 1, 0)' }],
        filters: [
          { column: 'delivered_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'carrier', operator: 'in', value: '${carrier}' },
        ],
        summarize: [{ aggregation: 'AVG', field: 'on_time' }],
        groupBy: [{ column: 'delivered_ts', by: 'week' }],
      },
    },
    { kind: 'visualizeAs', widget: 'trend' },
    { kind: 'displayConfig', widget: 'trend', config: { title: 'On-time % per week', format: 'percent' } },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 3 } },

    // Late % by carrier
    { kind: 'pickTable', key: 'w-dd20-chart-late-by-carrier', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'late', formula: 'IF(DAYS(promised_date, delivered_ts) > 0, 100, 0)' }],
        filters: [
          { column: 'delivered_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'carrier', operator: 'in', value: '${carrier}' },
        ],
        summarize: [{ aggregation: 'AVG', field: 'late' }],
        groupBy: ['carrier'],
        sort: [{ column: 'late_avg', direction: 'DESC' }],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Late % by carrier', numbers: [{ field: 'late_avg', name: 'Late %' }] } },
    { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 4 } },

    // Delivery days by carrier
    { kind: 'pickTable', key: 'w-dd20-chart-boxplot-delivery-days-by-carrier', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'days_to_deliver', formula: 'DAYS(order_ts, delivered_ts)' }],
        filters: [
          { column: 'delivered_ts', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' },
          { column: 'carrier', operator: 'in', value: '${carrier}' },
        ],
        limit: 10000,
      },
    },
    { kind: 'visualizeAs', widget: 'chart' },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Delivery days by carrier', type: 'boxplot', x: 'carrier', numbers: [{ field: 'days_to_deliver' }] },
    },
    { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 4 } },

    // Late deliveries by country, % (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd20-map-late-by-country' },
    {
      kind: 'sql',
      sql: `SELECT g.country AS country,
       CASE WHEN count(*) >= 60
            THEN round(100.0 * count(CASE WHEN o.delivered_ts::DATE > o.promised_date THEN 1 END) / count(*), 2)
       END AS late_pct
FROM dash_demo.orders o
JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
WHERE o.delivered_ts IS NOT NULL
  AND o.delivered_ts >= \${dateFrom}
  AND o.delivered_ts < \${dateTo__next_day}
  AND o.carrier IN (\${carrier})
GROUP BY g.country
ORDER BY g.country`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it reads several tables together (JOIN)'] },
    { kind: 'displayConfig', widget: 'map', config: { title: 'Late deliveries by country, %' } },
    { kind: 'place', grid: { x: 0, y: 8, w: 5, h: 4 } },

    // Late orders (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd20-table-late-orders' },
    {
      kind: 'sql',
      sql: `SELECT o.order_id AS order_id,
       o.carrier AS carrier,
       g.country AS country,
       o.promised_date AS promised_date,
       o.delivered_ts::DATE AS delivered_date,
       date_diff('day', o.promised_date, o.delivered_ts::DATE) AS days_late
FROM dash_demo.orders o
JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
WHERE o.delivered_ts IS NOT NULL
  AND o.delivered_ts >= \${dateFrom}
  AND o.delivered_ts < \${dateTo__next_day}
  AND o.carrier IN (\${carrier})
  AND o.delivered_ts::DATE > o.promised_date
ORDER BY days_late DESC, o.delivered_ts DESC`,
    },
    {
      kind: 'displayConfig',
      widget: 'tabulator',
      config: {
        title: 'Late orders',
        pageSize: 10,
        columns: { order_id: { title: 'Order' }, promised_date: { title: 'Promised' }, delivered_date: { title: 'Delivered' } },
      },
    },
    { kind: 'place', grid: { x: 5, y: 8, w: 7, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
