// Dashboard Demo 05, Product Performance, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-product-performance',
  nn: 5,
  title: 'Product Performance',
  steps: [
    { kind: 'settings', settings: { currency: 'EUR' } },
    {
      kind: 'filters',
      filters: [
        { label: 'Category', column: 'dash_demo.products.category' },
        { label: 'How many', id: 'topN', asks: 'list', choices: '5, 10, 25', required: true, startsWith: 10 },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd05-text-title',
      text: `## Product Performance

Products rated under 3.5 stars sell about 40% fewer units per product; the AeroDesk Pro standing desk (3.2 stars) has a 17.5% return rate since April 2026.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Rating against units sold, one dot per product (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd05-chart-rating-vs-units', table: 'dash_demo.order_lines' },
    {
      kind: 'sql',
      sql: `SELECT p.rating AS rating,
       sum(l.qty) AS units,
       p.name AS product
FROM dash_demo.order_lines l
JOIN dash_demo.orders o ON o.order_id = l.order_id
JOIN dash_demo.products p ON p.product_id = l.product_id
WHERE o.status <> 'cancelled'
  AND p.category = \${category}
GROUP BY 1, 3
ORDER BY rating`,
    },
    { kind: 'look', at: 'visual', sees: ['This is what your SQL asks. A change here writes it anew'] },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Rating against units sold, one dot per product',
        type: 'scatter',
        x: 'rating',
        numbers: [{ field: 'units', name: 'Units sold' }],
      },
    },
    { kind: 'place', grid: { x: 0, y: 1, w: 6, h: 4 } },

    // Discount % against return rate, sized by revenue, last six months (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd05-chart-discount-vs-return-rate', table: 'dash_demo.order_lines' },
    {
      kind: 'sql',
      sql: `SELECT p.name AS product,
       round(avg(l.discount_pct), 2) AS discount_pct,
       round(100.0 * count(DISTINCT CASE WHEN o.status = 'returned' THEN o.order_id END)
             / count(DISTINCT o.order_id), 2) AS return_rate_pct,
       round(sum(l.line_amount), 2) AS revenue
FROM dash_demo.order_lines l
JOIN dash_demo.orders o ON o.order_id = l.order_id
JOIN dash_demo.products p ON p.product_id = l.product_id
WHERE o.order_ts >= date_trunc('month', (SELECT a.as_of FROM dash_demo.as_of a)) - INTERVAL 5 MONTH
  AND p.category = \${category}
GROUP BY 1
ORDER BY return_rate_pct DESC`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Discount % against return rate, sized by revenue, last six months',
        type: 'bubble',
        x: 'discount_pct',
        numbers: [{ field: 'return_rate_pct' }],
        bubbleSize: 'revenue',
      },
    },
    { kind: 'place', grid: { x: 6, y: 1, w: 6, h: 4 } },

    // Top by gross margin
    { kind: 'pickTable', key: 'w-dd05-chart-top-n-by-margin', table: 'dash_demo.order_lines' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'gross_margin', left: 'line_amount', by: '-', right: 'line_cost' }],
        filters: [{ column: 'order.status', operator: 'not_equals', value: 'cancelled' }],
        summarize: [{ aggregation: 'SUM', field: 'gross_margin' }],
        groupBy: ['product.name'],
        sort: [{ column: 'gross_margin_sum', direction: 'DESC' }],
        limit: '${topN}',
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Top by gross margin', numbers: [{ field: 'gross_margin_sum', name: 'Gross margin' }] } },
    { kind: 'place', grid: { x: 0, y: 5, w: 6, h: 4 } },

    // Bottom by gross margin
    { kind: 'pickTable', key: 'w-dd05-chart-bottom-n-by-margin', table: 'dash_demo.order_lines' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'gross_margin', left: 'line_amount', by: '-', right: 'line_cost' }],
        filters: [{ column: 'order.status', operator: 'not_equals', value: 'cancelled' }],
        summarize: [{ aggregation: 'SUM', field: 'gross_margin' }],
        groupBy: ['product.name'],
        sort: [{ column: 'gross_margin_sum', direction: 'ASC' }],
        limit: '${topN}',
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Bottom by gross margin', numbers: [{ field: 'gross_margin_sum', name: 'Gross margin' }] } },
    { kind: 'place', grid: { x: 6, y: 5, w: 6, h: 4 } },

    // All products
    { kind: 'pickTable', key: 'w-dd05-table-all-products', table: 'dash_demo.products' },
    {
      kind: 'visualQuery',
      query: {
        sort: [{ column: 'name', direction: 'ASC' }],
        columns: ['sku', 'name', 'category', 'brand', 'unit_cost', 'list_price', 'launch_date', 'discontinued', 'rating'],
      },
    },
    { kind: 'displayConfig', widget: 'tabulator', config: { title: 'All products', pageSize: 25 } },
    { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 5 } },

    { kind: 'publish' },
  ],
};

export default recipe;
