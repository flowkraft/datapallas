reportParameters {
  parameter('year') {
    type 'date'
    label 'Year'
    defaultValue '{dataToday:startOf year}'
    required true
    control 'select'
    choices 'SELECT DISTINCT CAST(date_trunc(\'year\', order_ts) AS VARCHAR) AS value, CAST(year(order_ts) AS VARCHAR) AS label FROM dash_demo.orders ORDER BY value DESC'
  }
}
