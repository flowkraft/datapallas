reportParameters {
  parameter('year') {
    label 'Year'
    type 'date'
    control 'select'
    choices 'SELECT DISTINCT CAST(CAST(date_trunc(\'year\', order_ts) AS DATE) AS VARCHAR) AS value, CAST(year(order_ts) AS VARCHAR) AS label\nFROM dash_demo.orders\nORDER BY value DESC'
    required true
    defaultValue '{dataToday:startOf year}'
  }
}
