// The other cube the API contract tests ask (OutsideCalls): nothing in it but what a cube needs, so that what an
// answer may come without is seen missing.
cube {
  table '"Orders"'

  dimension('City') {
    sql '${table}."ShipCity"'
    type 'string'
  }
  measure('Freight') {
    sql '${table}."Freight"'
    type 'sum'
  }
  segment('shipped') {
    where '${table}."ShippedDate" IS NOT NULL'
  }
  hierarchy('geography') {
    levels 'City'
  }
}
