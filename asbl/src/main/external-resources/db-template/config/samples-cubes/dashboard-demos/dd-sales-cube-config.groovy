// ═══════════════════════════════════════════════════════════════════════════
// Demo Sales — what was sold, line by line
// ═══════════════════════════════════════════════════════════════════════════
//
// What it holds: one row per order line, with the order it belongs to, the
// customer who placed it, the city the order went to and the product sold.
//
// Grain: one order line. Revenue, Cost, Gross Profit, Margin and Units are all
// per line; Orders counts the different orders those lines belong to, which is
// why it is a count of distinct order_id and not a count of rows. Nothing that
// lives on the order and not on the line - the shipping fee, the order's tax -
// is a measure here: summed at line grain it would be counted once per line.
// The finance cube answers those questions on the invoice.
//
// Joins, all manyToOne, so no measure is multiplied:
//   dash_demo.orders on order_id, dash_demo.products on product_id, and, hanging
//   off the order, dash_demo.customers on customer_id and dash_demo.geo_cities
//   on city_id. The generator writes them as LEFT joins.
//
// Cancelled orders: every measure carries the same filter the demo data's own
// truths use, status <> 'cancelled', so a number read here is the number the
// dashboards show. The 508 cancelled orders are still in the cube - Order
// Status has them, and a count of lines would see them - they simply do not
// count as sales.
//
// What it can answer: revenue and margin by month, quarter or year, by Channel,
// Country, Category, Brand, Product and customer Segment; how many orders and
// how many units are behind that revenue; and which of those splits is carrying
// the rest.
//
// Data: dash_demo.order_lines (59,996 lines, 58,706 of them sold), which is
// 54,411,955.71 of revenue against 36,466,647.26 of cost on 23,492 orders.
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table 'dash_demo.order_lines'
  label 'Demo Sales'
  description 'Revenue, cost, margin and units, by month, channel, country, category, brand and segment'
  currency 'EUR'

  join('dash_demo.orders') {
    label 'Orders'
    description 'The order the line belongs to'
    on '${table}.order_id = dash_demo.orders.order_id'
    relationship 'manyToOne'
  }
  join('dash_demo.products') {
    label 'Products'
    description 'The product the line sold'
    on '${table}.product_id = dash_demo.products.product_id'
    relationship 'manyToOne'
  }
  join('dash_demo.customers') {
    label 'Customers'
    description 'The customer who placed the order'
    via 'dash_demo.orders'
    on 'dash_demo.orders.customer_id = dash_demo.customers.customer_id'
    relationship 'manyToOne'
  }
  join('dash_demo.geo_cities') {
    label 'Cities'
    description 'The city the order was shipped to, and the country it is in'
    via 'dash_demo.orders'
    on 'dash_demo.orders.city_id = dash_demo.geo_cities.city_id'
    relationship 'manyToOne'
  }

  dimension('OrderId') {
    label 'Order'
    description 'The order number the line belongs to'
    sql '${table}.order_id'
    type 'number'
  }
  dimension('OrderedAt') {
    label 'Ordered'
    description 'When the order was placed. Group it by month, quarter or year'
    sql 'dash_demo.orders.order_ts'
    type 'time'
  }
  dimension('Channel') {
    label 'Channel'
    description 'Where the order came from: web, mobile_app, marketplace or sales_rep'
    sql 'dash_demo.orders.channel'
    type 'string'
  }
  dimension('OrderStatus') {
    label 'Order Status'
    description 'completed, returned or cancelled. The measures leave the cancelled orders out'
    sql 'dash_demo.orders.status'
    type 'string'
  }
  dimension('Country') {
    label 'Country'
    description 'The country the order was shipped to'
    sql 'dash_demo.geo_cities.country'
    type 'string'
  }
  dimension('Category') {
    label 'Category'
    description 'The category the product is in'
    sql 'dash_demo.products.category'
    type 'string'
  }
  dimension('Brand') {
    label 'Brand'
    description 'The brand the product is sold under'
    sql 'dash_demo.products.brand'
    type 'string'
  }
  dimension('Product') {
    label 'Product'
    description 'The product the line sold'
    sql 'dash_demo.products.name'
    type 'string'
  }
  dimension('Segment') {
    label 'Segment'
    description 'The segment the customer is in: Consumer, SMB or Enterprise'
    sql 'dash_demo.customers.segment'
    type 'string'
  }

  measure('Revenue') {
    label 'Revenue'
    description 'What was sold, at line level, on the orders that were not cancelled'
    sql '${table}.line_amount'
    type 'sum'
    format 'currency'
    where "dash_demo.orders.status <> 'cancelled'"
  }
  measure('Cost') {
    label 'Cost'
    description 'What the items sold cost us, on the orders that were not cancelled'
    sql '${table}.line_cost'
    type 'sum'
    format 'currency'
    where "dash_demo.orders.status <> 'cancelled'"
  }
  measure('GrossProfit') {
    label 'Gross Profit'
    description 'Revenue less Cost. PICK THIS WHEN: the question is what the sales left, not what they were worth'
    sql '${Revenue} - ${Cost}'
    type 'calculated'
    format 'currency'
  }
  measure('MarginPct') {
    label 'Margin %'
    description "Gross Profit as a share of Revenue, a fraction from 0.0 to 1.0 shown as a percentage. PICK THIS WHEN: comparing categories, brands or countries that do not sell the same amount, where the profit alone says nothing. It follows the filters: with Category = Laptops it is that category's own margin"
    sql '1.0 * ${GrossProfit} / NULLIF(${Revenue}, 0)'
    type 'calculated'
    format 'percent'
  }
  measure('Qty') {
    label 'Units'
    description 'How many items were sold, on the orders that were not cancelled'
    sql '${table}.qty'
    type 'sum'
    format 'number'
    where "dash_demo.orders.status <> 'cancelled'"
  }
  measure('Orders') {
    label 'Orders'
    description 'How many different orders the lines in the answer belong to. PICK THIS WHEN: the question is how many orders, not how many lines - an order with four lines is one order'
    sql '${table}.order_id'
    type 'countUnique'
    where "dash_demo.orders.status <> 'cancelled'"
  }

  segment('returned') {
    label 'Returned'
    description 'Lines on orders that came back'
    where "dash_demo.orders.status = 'returned'"
  }
  segment('online') {
    label 'Online'
    description 'Lines on orders placed on the web or in the mobile app'
    where "dash_demo.orders.channel IN ('web', 'mobile_app')"
  }
}
