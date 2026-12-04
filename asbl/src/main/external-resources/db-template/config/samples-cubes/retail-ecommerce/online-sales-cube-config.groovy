// ═══════════════════════════════════════════════════════════════════════════
// Online Sales — the online store
// ═══════════════════════════════════════════════════════════════════════════
//
// What it holds: one row per order, with its customer and — through the order
// lines — the products on it, so the same sale reads by order or line by line.
//
// Joins: cube_demo.shop_order_lines on order_id, oneToMany; through it
// cube_demo.shop_products on product_id, manyToOne; and
// cube_demo.shop_customers on customer_id, manyToOne. All LEFT joins, so a
// guest order with no customer still counts.
//
// Grain: one row per order. The oneToMany join to the lines repeats an order
// once per line, and the generator handles that by itself: a measure that lives
// on the order (Orders, ShippingFees) is summed once per order in a WITH, while
// a measure that lives on the line (Lines, Units, GrossSales, AvgDiscountPct)
// is summed over the lines. Germany answers 749 orders, not the 2,108 line rows
// the join produces, and the shipping fee is added once per order however many
// lines it has.
//
// What it can answer:
//   - how much was sold and to how many people (Orders, GrossSales, NetSales,
//     Units, Customers, ShippingFees, AvgOrderValue);
//   - line by line: how many lines and at what discount (Lines, DiscountPct,
//     AvgDiscountPct, LineNo);
//   - what a sale leaves and what it gave away (Cost of Goods, Gross Margin,
//     Margin %, Discount Given, Discount Rate), each with the format it is shown
//     in, and the cube's one currency (EUR);
//   - by where the customer is (Country, City), since when they have been one
//     (Customer Since), by what was bought (Category, Brand, Product, SKU), by
//     when (OrderDate, readable by day, week, month, quarter or year) and by how
//     the order came in (Channel, Status);
//   - with the shipped and guest_orders segments for the two questions worth
//     asking on their own.
//
// Net Sales is the figure a finance team reports: the line value after the
// line discount, on orders that were neither cancelled nor returned. The
// status test is the measure's own where, so Net Sales means the same thing
// wherever it is read, beside a Gross Sales that counts every status.
//
// A period is the Ordered filter: the sales-for-a-period story presets it to
// the quarter the data is in, written relative to the data's own today
// ({dataToday}), and the viewer moves it or takes it off like any other chip.
//
// Data: cube_demo.shop_orders (3,000 orders, 240 of them guest orders),
// cube_demo.shop_order_lines (8,500 lines), cube_demo.shop_products (80) and
// cube_demo.shop_customers (400).
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table 'cube_demo.shop_orders'
  label 'Online Sales'
  description 'Orders, shipping fees and sales, by country and by product category'
  currency 'EUR'

  join('cube_demo.shop_order_lines') {
    label 'Order Lines'
    description 'The lines of the order'
    on '${table}.order_id = cube_demo.shop_order_lines.order_id'
    relationship 'oneToMany'
  }
  join('cube_demo.shop_products') {
    label 'Products'
    description 'The product on the order line'
    on 'cube_demo.shop_order_lines.product_id = cube_demo.shop_products.product_id'
    relationship 'manyToOne'
    via 'cube_demo.shop_order_lines'
  }
  join('cube_demo.shop_customers') {
    label 'Customers'
    description 'The customer who placed the order. Empty on a guest order'
    on '${table}.customer_id = cube_demo.shop_customers.customer_id'
    relationship 'manyToOne'
  }

  dimension('OrderId') {
    label 'Order'
    description 'The order number'
    sql '${table}.order_id'
    type 'number'
    primaryKey true
  }
  dimension('OrderDate') {
    label 'Ordered'
    description 'The day the order was placed'
    sql '${table}.order_date'
    type 'time'
  }
  dimension('Status') {
    label 'Status'
    description 'Where the order stands'
    sql '${table}.status'
    type 'string'
  }
  dimension('Channel') {
    label 'Channel'
    description 'How the order came in'
    sql '${table}.channel'
    type 'string'
  }
  dimension('Country') {
    label 'Country'
    description 'The country of the customer. Empty on a guest order'
    sql 'cube_demo.shop_customers.country'
    type 'string'
  }
  dimension('City') {
    label 'City'
    description 'The city of the customer. Empty on a guest order'
    sql 'cube_demo.shop_customers.city'
    type 'string'
  }
  dimension('SignupDate') {
    label 'Customer Since'
    description 'The day the customer signed up. Empty on a guest order'
    sql 'cube_demo.shop_customers.signup_date'
    type 'time'
  }
  dimension('Category') {
    label 'Category'
    description 'The product category on the order line'
    sql 'cube_demo.shop_products.category'
    type 'string'
  }
  dimension('Brand') {
    label 'Brand'
    description 'The product brand on the order line'
    sql 'cube_demo.shop_products.brand'
    type 'string'
  }
  dimension('Product') {
    label 'Product'
    description 'The product on the order line'
    sql 'cube_demo.shop_products.name'
    type 'string'
  }
  dimension('Sku') {
    label 'SKU'
    description 'The product code on the order line'
    sql 'cube_demo.shop_products.sku'
    type 'string'
  }
  dimension('LineNo') {
    label 'Line'
    description 'Which line of the order this is'
    sql 'cube_demo.shop_order_lines.line_no'
    type 'number'
  }
  dimension('DiscountPct') {
    label 'Discount %'
    description 'The discount given on the order line'
    sql 'cube_demo.shop_order_lines.discount_pct'
    type 'number'
  }

  measure('Orders') {
    label 'Orders'
    description 'How many orders there are. An order with ten lines still counts once'
    type 'count'
  }
  measure('ShippingFees') {
    label 'Shipping Fees'
    description 'The shipping fees, added up once per order'
    sql '${table}.shipping_fee'
    type 'sum'
    format 'currency'
  }
  measure('GrossSales') {
    label 'Gross Sales'
    description 'What was sold, before discount: quantity times unit price on every order line'
    sql 'cube_demo.shop_order_lines.qty * cube_demo.shop_order_lines.unit_price'
    type 'sum'
    format 'currency'
  }
  measure('NetSales') {
    label 'Net Sales'
    description 'What was sold after the discount on each line, on the orders that were neither cancelled nor returned'
    sql 'cube_demo.shop_order_lines.qty * cube_demo.shop_order_lines.unit_price * (100 - cube_demo.shop_order_lines.discount_pct) * 0.01'
    type 'sum'
    format 'currency'
    where "\${table}.status NOT IN ('Cancelled', 'Returned')"
  }
  measure('ShareOfNetSales') {
    label 'Share of Net Sales'
    description "This group's share of the net sales of every group in the answer (0.0 to 1.0). PICK THIS WHEN: asking which categories, channels or countries carry the business. It follows the filters: with Country = Germany, each share is of Germany's total, not of the whole shop"
    sql '${NetSales}'
    type 'calculated'
    shareOfTotal true
    format 'percent'
  }
  measure('Units') {
    label 'Units'
    description 'How many items were sold'
    sql 'cube_demo.shop_order_lines.qty'
    type 'sum'
    format 'number'
  }
  measure('Customers') {
    label 'Customers'
    description 'How many different customers ordered. A guest order counts nobody'
    sql '${table}.customer_id'
    type 'countUnique'
  }
  measure('AvgOrderValue') {
    label 'Average Order Value'
    description 'What an order is worth on average, before discount'
    sql '${GrossSales} / NULLIF(${Orders}, 0)'
    type 'calculated'
    format 'currency'
  }
  measure('Lines') {
    label 'Lines'
    description 'How many order lines there are. An order with ten lines counts ten'
    sql 'cube_demo.shop_order_lines.line_no'
    type 'count'
  }
  measure('AvgDiscountPct') {
    label 'Average Discount %'
    description 'The average discount on an order line'
    sql 'cube_demo.shop_order_lines.discount_pct'
    type 'average'
  }

  // ── The board pack: what a sale costs, what it leaves, and what it gave away ──
  // Each one carries its own format, so every table, chart and export shows it the
  // same way, and the two ratios are worked out by the query - a total is the ratio
  // of the totals, never the average of the rows.
  measure('UnitsSold') {
    label 'Units Sold'
    description 'How many items were sold, on the orders that were neither cancelled nor returned. PICK THIS WHEN: the question is about the margin the sales left, next to Net Sales and Cost of Goods.'
    sql 'cube_demo.shop_order_lines.qty'
    type 'sum'
    format 'number'
    where "\${table}.status NOT IN ('Cancelled', 'Returned')"
  }
  measure('CostOfGoods') {
    label 'Cost of Goods'
    description 'What the items sold cost to buy, on the orders that were neither cancelled nor returned'
    sql 'cube_demo.shop_order_lines.qty * cube_demo.shop_products.cost_price'
    type 'sum'
    format 'currency'
    where "\${table}.status NOT IN ('Cancelled', 'Returned')"
  }
  measure('GrossMargin') {
    label 'Gross Margin'
    description 'What is left of Net Sales after the cost of the goods'
    sql '${NetSales} - ${CostOfGoods}'
    type 'calculated'
    format 'currency'
  }
  measure('MarginPct') {
    label 'Margin %'
    description 'Gross Margin as a share of Net Sales (0.0 to 1.0). PICK THIS WHEN: comparing how profitable categories, brands or channels are, not how big they are'
    sql '${GrossMargin} / NULLIF(${NetSales}, 0)'
    type 'calculated'
    format 'percent'
  }
  measure('DiscountGiven') {
    label 'Discount Given'
    description 'The money the line discounts gave away, on the orders that were neither cancelled nor returned'
    sql 'cube_demo.shop_order_lines.qty * cube_demo.shop_order_lines.unit_price * cube_demo.shop_order_lines.discount_pct * 0.01'
    type 'sum'
    format 'currency'
    where "\${table}.status NOT IN ('Cancelled', 'Returned')"
  }
  measure('DiscountRate') {
    label 'Discount Rate'
    description 'What the discounts gave away, as a share of what those orders were worth before them (0.0 to 1.0). Net Sales plus Discount Given is that figure. PICK THIS WHEN: asking how much of the price is being given away, weighted by what was sold - Average Discount % weighs every line the same'
    sql '${DiscountGiven} / NULLIF(${DiscountGiven} + ${NetSales}, 0)'
    type 'calculated'
    format 'percent'
  }

  segment('shipped') {
    label 'Shipped'
    description 'Orders that have left the warehouse'
    where "\${table}.status = 'Shipped'"
  }
  segment('guest_orders') {
    label 'Guest orders'
    description 'Orders placed without an account'
    where "\${table}.customer_id IS NULL"
  }
}
