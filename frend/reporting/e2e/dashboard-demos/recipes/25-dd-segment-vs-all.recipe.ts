// Dashboard Demo 25, Segment vs Everyone, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-segment-vs-all',
  nn: 25,
  title: 'Segment vs Everyone',
  steps: [
    {
      kind: 'filters',
      filters: [
        {
          label: 'Country',
          asks: 'list',
          required: true,
          startsWith: 'Poland',
          choices: `SELECT g.country
FROM dash_demo.orders o
JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
GROUP BY g.country
HAVING count(*) >= 400
ORDER BY g.country`,
        },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd25-text-title',
      text: `## Segment vs Everyone

Poland is a smaller basket and a faster market: 1,944.91 an order against 2,756.55 everywhere, returns no different at 5.93% against 5.97%, but quarterly revenue at 208.67 against the company's 139.44 since the start of 2024. It buys more Smart Home, 12.2% of its revenue against 10.58%, and a little more on the app, 21.37% of its orders against 20.55% - the assortment difference is real, the channel difference is under a point.

Every tile on this page is a pair: the country on the left, the whole company beside it, so the second number in each pair does not move when the filter does. The index starts both lines at 100 in their own first quarter and is **quarterly, not monthly** - Japan places about 15 orders a month, which draws a jagged line, and about 70 a quarter, which draws a readable one. The select offers **only countries with at least 400 orders**, so the comparison is like for like; the smaller countries are in every other demo. Returns and the channel mix count every order placed, the basket and the category shares what was sold.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Average order here (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd25-kpi-aov-here' },
    {
      kind: 'sql',
      sql: `SELECT round(avg(o.total_amount), 2) AS aov_here
FROM dash_demo.orders o
JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
WHERE o.status <> 'cancelled'
  AND g.country = \${country}`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it reads several tables together (JOIN)'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Average order here', currency: 'EUR' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 3 } },

    // Average order everywhere
    { kind: 'pickTable', key: 'w-dd25-kpi-aov-everywhere', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'status', operator: 'not_equals', value: 'cancelled' }],
        summarize: [{ aggregation: 'AVG', field: 'total_amount' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['AS "total_amount_avg"', 'WHERE "status"'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Average order everywhere' } },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 3 } },

    // Return rate here (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd25-kpi-return-rate-here' },
    {
      kind: 'sql',
      sql: `SELECT round(count(CASE WHEN o.status = 'returned' THEN 1 END)
             / count(*)::DOUBLE, 4) AS return_rate_here
FROM dash_demo.orders o
JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
WHERE true
  AND g.country = \${country}`,
    },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 3 } },

    // Return rate everywhere
    { kind: 'pickTable', key: 'w-dd25-kpi-return-rate-everywhere', table: 'dash_demo.orders' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'returned', formula: 'IF(status = \'returned\', 1, 0)' }],
        summarize: [{ aggregation: 'AVG', field: 'returned' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Return rate everywhere', format: 'percent' } },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 3 } },

    // Category share: here vs everyone (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd25-chart-category-share-here-vs-everyone' },
    {
      kind: 'sql',
      sql: `WITH per_category AS (
  SELECT pr.category AS category,
         sum(CASE WHEN g.country = \${country} THEN l.line_amount ELSE 0 END) AS here,
         sum(l.line_amount) AS everywhere
  FROM dash_demo.order_lines l
  JOIN dash_demo.orders o ON o.order_id = l.order_id
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  JOIN dash_demo.products pr ON pr.product_id = l.product_id
  WHERE o.status <> 'cancelled'
  GROUP BY pr.category
)
SELECT c.category AS category,
       round(100.0 * c.here / sum(c.here) OVER (), 2) AS share_here_pct,
       round(100.0 * c.everywhere / sum(c.everywhere) OVER (), 2) AS share_everywhere_pct
FROM per_category c
ORDER BY share_here_pct DESC`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Category share: here vs everyone',
        numbers: [
          { field: 'share_here_pct', name: 'Here, % of revenue' },
          { field: 'share_everywhere_pct', name: 'Everywhere, % of revenue' },
        ],
      },
    },
    { kind: 'place', grid: { x: 0, y: 4, w: 12, h: 4 } },

    // Quarterly revenue index, here vs everyone, first quarter = 100 (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd25-chart-quarterly-index' },
    {
      kind: 'sql',
      sql: `WITH per_quarter AS (
  SELECT date_trunc('quarter', o.order_ts)::DATE AS quarter,
         sum(CASE WHEN g.country = \${country} THEN o.total_amount ELSE 0 END) AS here,
         sum(o.total_amount) AS everywhere
  FROM dash_demo.orders o
  JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
  WHERE o.status <> 'cancelled'
  GROUP BY quarter
)
SELECT q.quarter AS quarter,
       round(100.0 * q.here / first_value(q.here) OVER (ORDER BY q.quarter), 2) AS index_here,
       round(100.0 * q.everywhere / first_value(q.everywhere) OVER (ORDER BY q.quarter), 2) AS index_everywhere
FROM per_quarter q
ORDER BY q.quarter`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Quarterly revenue index, here vs everyone, first quarter = 100',
        numbers: [{ field: 'index_here', name: 'Here' }, { field: 'index_everywhere', name: 'Everywhere' }],
      },
    },
    { kind: 'place', grid: { x: 0, y: 8, w: 8, h: 4 } },

    // Channel mix here (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd25-chart-channel-mix-here' },
    {
      kind: 'sql',
      sql: `SELECT o.channel AS channel,
       round(100.0 * count(*) / sum(count(*)) OVER (), 2) AS share_pct
FROM dash_demo.orders o
JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
WHERE true
  AND g.country = \${country}
GROUP BY o.channel
ORDER BY share_pct DESC`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Channel mix here', type: 'pie' } },
    { kind: 'place', grid: { x: 8, y: 8, w: 4, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
