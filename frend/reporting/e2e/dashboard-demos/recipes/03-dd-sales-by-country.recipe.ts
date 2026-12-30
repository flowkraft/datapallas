// Dashboard Demo 03, Sales by Country, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-sales-by-country',
  nn: 3,
  title: 'Sales by Country',
  steps: [
    { kind: 'settings', settings: { currency: 'EUR' } },
    {
      kind: 'filters',
      filters: [
        { label: 'Region', column: 'dash_demo.geo_cities.region', pick: 'buttons' },
        { label: 'Countries', column: 'dash_demo.geo_cities.country', pick: 'several' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd03-text-title',
      text: `## Sales by Country

Germany is the largest market, Canada grows fastest (about +49%), and Japan has the largest orders.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Revenue by country
    { kind: 'pickTable', key: 'w-dd03-map-revenue-by-country', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'status', operator: 'not_equals', value: 'cancelled' }],
        summarize: [{ aggregation: 'SUM', field: 'total_amount' }],
        groupBy: ['city.country'],
        sort: [{ column: 'total_amount_sum', direction: 'DESC' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['LEFT JOIN "dash_demo"."geo_cities"', 'GROUP BY'] },
    { kind: 'displayConfig', widget: 'map', config: { title: 'Revenue by country' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 8, h: 5 } },

    // Average order value by country, top 10
    { kind: 'pickTable', key: 'w-dd03-chart-average-order-value-by-country', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'status', operator: 'not_equals', value: 'cancelled' }],
        summarize: [{ aggregation: 'AVG', field: 'total_amount' }],
        groupBy: ['city.country'],
        sort: [{ column: 'total_amount_avg', direction: 'DESC' }],
        limit: 10,
      },
    },
    { kind: 'visualizeAs', widget: 'chart' },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Average order value by country, top 10',
        type: 'row',
        numbers: [{ field: 'total_amount_avg', name: 'Average order' }],
      },
    },
    { kind: 'place', grid: { x: 8, y: 1, w: 4, h: 5 } },

    // Orders by city (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd03-map-orders-by-city', table: 'dash_demo.orders' },
    {
      kind: 'sql',
      sql: `SELECT g.city AS city,
       g.country AS country,
       g.latitude AS latitude,
       g.longitude AS longitude,
       count(*) AS orders
FROM dash_demo.orders o
JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
WHERE o.status <> 'cancelled'
  AND g.region = \${region}
  AND g.country IN (\${countries})
GROUP BY 1, 2, 3, 4
ORDER BY orders DESC`,
    },
    { kind: 'place', grid: { x: 0, y: 6, w: 12, h: 5 } },

    // Growth by country (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd03-table-country-growth', table: 'dash_demo.orders' },
    {
      kind: 'sql',
      sql: `SELECT bucket AS country,
       round(revenue_this_year, 2) AS revenue_this_year,
       round(revenue_same_period_last_year, 2) AS revenue_same_period_last_year,
       round(100.0 * (revenue_this_year / nullif(revenue_same_period_last_year, 0) - 1), 2) AS growth_pct
FROM (SELECT CASE WHEN c.orders_this_year >= 150 THEN c.country ELSE 'Other countries' END AS bucket,
             sum(c.revenue_this_year) AS revenue_this_year,
             sum(c.revenue_same_period_last_year) AS revenue_same_period_last_year
      FROM (SELECT g.country AS country,
                   count(CASE WHEN o.order_ts >= date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a)) THEN 1 END) AS orders_this_year,
                   sum(CASE WHEN o.order_ts >= date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a)) THEN o.total_amount ELSE 0 END) AS revenue_this_year,
                   sum(CASE WHEN o.order_ts >= date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a)) - INTERVAL 1 YEAR AND o.order_ts < (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 1 YEAR + INTERVAL 1 DAY THEN o.total_amount ELSE 0 END) AS revenue_same_period_last_year
            FROM dash_demo.orders o
            JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
            WHERE o.status <> 'cancelled'
              AND g.region = \${region}
              AND g.country IN (\${countries})
            GROUP BY 1) c
      GROUP BY 1) f
ORDER BY CASE WHEN bucket = 'Other countries' THEN 1 ELSE 0 END, growth_pct DESC`,
    },
    { kind: 'visualizeAs', widget: 'tabulator' },
    { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Growth by country', pageSize: 10 } },
    { kind: 'place', grid: { x: 0, y: 11, w: 12, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
