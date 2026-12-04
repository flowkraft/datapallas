reportParameters {
  parameter('year') {
    type 'date'
    label 'Year'
    defaultValue '{dataToday:startOf year}'
    required true
    control 'select'
    choices 'SELECT DISTINCT CAST(date_trunc(\'year\', month) AS VARCHAR) AS value, CAST(year(month) AS VARCHAR) AS label FROM dash_demo.sales_targets ORDER BY value DESC'
  }
  parameter('region') {
    type 'string'
    label 'Region'
    required false
    control 'radio'
    choices 'SELECT \'\' AS value, \'-- All regions --\' AS label UNION ALL SELECT DISTINCT region AS value, region AS label FROM dash_demo.sales_targets ORDER BY label'
  }
}
