reportParameters {
  parameter('dateFrom') {
    label 'From'
    type 'date'
    required true
    defaultValue '{dataToday:minus 7 quarters, startOf quarter}'
  }
  parameter('dateTo') {
    label 'To'
    type 'date'
    required true
    defaultValue '{dataToday}'
  }
  parameter('category') {
    label 'Category'
    type 'string'
    control 'select'
    choices 'SELECT DISTINCT "category" FROM "dash_demo"."products" WHERE "category" IS NOT NULL ORDER BY "category"'
  }
}
