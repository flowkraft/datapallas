reportParameters {
  parameter('dateFrom') {
    type 'date'
    label 'From'
    defaultValue '{dataToday:minus 7 quarter, startOf quarter}'
    required true
    control 'date'
  }
  parameter('dateTo') {
    type 'date'
    label 'To'
    defaultValue '{dataToday}'
    required true
    control 'date'
  }
  parameter('category') {
    type 'string'
    label 'Category'
    required false
    control 'select'
    choices 'SELECT \'\' AS value, \'-- All categories --\' AS label UNION ALL SELECT DISTINCT p.category AS value, p.category AS label FROM dash_demo.products p ORDER BY label'
  }
}
