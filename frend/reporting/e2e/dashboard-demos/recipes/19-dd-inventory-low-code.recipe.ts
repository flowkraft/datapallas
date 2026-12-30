// Dashboard Demo 19, Inventory & Stock Health (low-code): the low-code twin of 19-dd-inventory.recipe.ts, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-inventory-low-code',
  nn: 19,
  title: 'Inventory & Stock Health (low-code)',
  steps: [
    { kind: 'settings', settings: { currency: 'EUR' } },
    {
      kind: 'filters',
      filters: [
        { label: 'Warehouse', column: 'dash_demo.warehouses.name' },
        { label: 'Below reorder level only', id: 'belowReorderOnly', asks: 'yesno', startsWith: true },
        { label: 'Category', column: 'dash_demo.products.category', pick: 'several' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd19-text-title',
      text: `## Inventory & Stock Health

14 SKUs are below their reorder level, 4 of them in Rotterdam, and Rotterdam is the warehouse with no room left: 94% of capacity against 71% in Frankfurt and 52% in Sao Paulo. 62,110.83 sits in 9 slow movers that have not sold in 90 days, none of them worth more than 6,979.31 on its own, and every one of them is in a different building - so the money to free is spread thin while the space problem is in one place.

The money in stock, the size of today's ordering job and the money stuck, then where there is room and what to clear, then the list to act on. **Below reorder level only** is ticked, so the table is today's reorder list; untick it to see all 1,000 stock rows. It moves the table alone - the three numbers keep their own meaning. Space used counts everything in a building, so it does not narrow with **Category**.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Stock value: how many there are, times what the product costs
    { kind: 'pickTable', key: 'w-dd19-kpi-stock-value', table: 'dash_demo.stock_levels' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'stock_value', left: 'qty_on_hand', by: '*', right: 'product.unit_cost' }],
        summarize: [{ aggregation: 'SUM', field: 'stock_value' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['LEFT JOIN "dash_demo"."products"', 'LEFT JOIN "dash_demo"."warehouses"'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Stock value' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 4, h: 2 } },

    // SKUs below reorder level
    { kind: 'pickTable', key: 'w-dd19-kpi-skus-below-reorder', table: 'dash_demo.stock_levels' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'qty_on_hand', operator: 'less_than', than: 'reorder_level' }],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'SKUs below reorder level' } },
    { kind: 'place', grid: { x: 4, y: 1, w: 4, h: 2 } },

    // Slow-mover value, no sale in 90 days (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd19-kpi-slow-mover-value', table: 'dash_demo.stock_levels' },
    {
      kind: 'sql',
      sql: `SELECT round(sum(sl.qty_on_hand * pr.unit_cost), 2) AS slow_mover_value
FROM dash_demo.stock_levels sl
JOIN dash_demo.products pr ON pr.product_id = sl.product_id
JOIN dash_demo.warehouses w ON w.warehouse_id = sl.warehouse_id
WHERE true
  AND w.name = \${warehouse}
  AND pr.category IN (\${category})
  AND (sl.last_sold_date IS NULL OR sl.last_sold_date < (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 90 DAY)`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it asks another query inside it'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Slow-mover value, no sale in 90 days' } },
    { kind: 'place', grid: { x: 8, y: 1, w: 4, h: 2 } },

    // Space used by warehouse, % of capacity
    { kind: 'pickTable', key: 'w-dd19-chart-space-used-by-warehouse', table: 'dash_demo.stock_levels' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'capacity_pct', formula: '100 * qty_on_hand / {warehouse.capacity_units}' }],
        without: ['product_category'],
        summarize: [{ aggregation: 'SUM', field: 'capacity_pct' }],
        groupBy: ['warehouse.name'],
        sort: [{ column: 'capacity_pct_sum', direction: 'DESC' }],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Space used by warehouse, % of capacity',
        numbers: [{ field: 'capacity_pct_sum', name: '% of capacity' }],
        axisMax: 100,
      },
    },
    { kind: 'place', grid: { x: 0, y: 3, w: 6, h: 5 } },

    // Slow movers by value, no sale in 90 days (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd19-chart-slow-movers-by-value', table: 'dash_demo.stock_levels' },
    {
      kind: 'sql',
      sql: `SELECT pr.sku || ' ' || pr.name AS product,
       round(sum(sl.qty_on_hand * pr.unit_cost), 2) AS stuck_value
FROM dash_demo.stock_levels sl
JOIN dash_demo.products pr ON pr.product_id = sl.product_id
JOIN dash_demo.warehouses w ON w.warehouse_id = sl.warehouse_id
WHERE true
  AND w.name = \${warehouse}
  AND pr.category IN (\${category})
  AND (sl.last_sold_date IS NULL OR sl.last_sold_date < (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 90 DAY)
GROUP BY pr.sku, pr.name
ORDER BY stuck_value DESC
LIMIT 10`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Slow movers by value, no sale in 90 days', numbers: [{ field: 'stuck_value', name: 'Value stuck' }] },
    },
    { kind: 'place', grid: { x: 6, y: 3, w: 6, h: 5 } },

    // Stock by SKU: each level beside the name of its product and of its warehouse
    { kind: 'pickTable', key: 'w-dd19-table-stock-by-sku', table: 'dash_demo.stock_levels' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'suggested_order', formula: 'IF(reorder_level - qty_on_hand > reorder_qty, reorder_level - qty_on_hand, reorder_qty)' }],
        filters: [{ column: 'qty_on_hand', operator: 'less_than', than: 'reorder_level', onlyWhile: { filter: 'belowReorderOnly', is: 'on' } }],
        columns: ['product.sku', 'product.name', 'product.category', 'warehouse.name', 'qty_on_hand', 'reorder_level'],
        sort: [{ column: 'suggested_order', direction: 'DESC' }, { column: 'product.sku', direction: 'ASC' }, { column: 'warehouse.name', direction: 'ASC' }],
        limit: 5000,
      },
    },
    { kind: 'visualizeAs', widget: 'tabulator' },
    {
      kind: 'displayConfig',
      widget: 'tabulator',
      config: { title: 'Stock by SKU', pageSize: 10, columns: { qty_on_hand: { title: 'On hand' } } },
    },
    { kind: 'place', grid: { x: 0, y: 8, w: 12, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
