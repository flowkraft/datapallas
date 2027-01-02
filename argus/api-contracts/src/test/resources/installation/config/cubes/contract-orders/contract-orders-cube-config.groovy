// The cube the API contract tests ask (OutsideCalls): small, and with everything a cube's answer can hold.
cube {
  table '"Orders"'
  label 'Orders'
  description 'The orders of the sample company'
  currency 'USD'

  dimension('OrderId') {
    label 'Order ID'
    description 'The number of the order'
    sql '${table}."OrderID"'
    type 'number'
    format '0'
    primaryKey true
  }
  dimension('OrderDate') {
    label 'Ordered'
    description 'The day it was ordered'
    // the sample database keeps its days as milliseconds
    sql 'datetime(${table}."OrderDate" / 1000, \'unixepoch\')'
    type 'time'
  }
  dimension('Country') {
    label 'Country'
    description 'Where the order goes'
    sql '${table}."ShipCountry"'
    type 'string'
    choices 'SELECT DISTINCT "ShipCountry" FROM "Orders" ORDER BY 1'
  }
  dimension('City') {
    label 'City'
    description 'The city it goes to'
    sql '${table}."ShipCity"'
    type 'string'
  }

  measure('Freight') {
    label 'Freight'
    description 'What the transport costs'
    sql '${table}."Freight"'
    type 'sum'
    format '#,##0.00'
    drillDown 'OrderId', 'Country', 'City'
  }
  // on purpose: what a cube answers about a member that has a mistake in it
  measure('Mistake') {
    label 'Mistake'
    description 'A measure of a type that does not exist'
    sql '${table}."Freight"'
    type 'no-such-type'
  }

  segment('shipped') {
    label 'Shipped'
    description 'The orders that left'
    where '${table}."ShippedDate" IS NOT NULL'
  }

  hierarchy('geography') {
    label 'Geography'
    levels 'Country', 'City'
  }
}
