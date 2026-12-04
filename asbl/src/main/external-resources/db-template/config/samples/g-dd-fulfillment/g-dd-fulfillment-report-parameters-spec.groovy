reportParameters {
  parameter('dateFrom') {
    type 'date'
    label 'From'
    defaultValue '{dataToday:minus 90 days}'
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
  parameter('carrier') {
    type 'string'
    label 'Carrier'
    required false
    control 'multiselect'
    choices 'SELECT DISTINCT o.carrier AS value, o.carrier AS label FROM dash_demo.orders o WHERE o.carrier IS NOT NULL ORDER BY label'
  }
}
