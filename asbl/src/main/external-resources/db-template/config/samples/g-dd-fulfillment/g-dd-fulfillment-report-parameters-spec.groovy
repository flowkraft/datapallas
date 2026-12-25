reportParameters {
  parameter('dateFrom') {
    label 'From'
    type 'date'
    required true
    defaultValue '{dataToday:minus 90 days}'
  }
  parameter('dateTo') {
    label 'To'
    type 'date'
    required true
    defaultValue '{dataToday}'
  }
  parameter('carrier') {
    label 'Carrier'
    type 'string'
    control 'multiselect'
    choices 'SELECT DISTINCT "carrier" FROM "dash_demo"."orders" WHERE "carrier" IS NOT NULL ORDER BY "carrier"'
  }
}
