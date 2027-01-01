reportParameters {
  parameter('year') {
    label 'Year'
    type 'date'
    control 'select'
    choices 'SELECT DISTINCT CAST(CAST(date_trunc(\'year\', month) AS DATE) AS VARCHAR) AS value, CAST(year(month) AS VARCHAR) AS label\nFROM dash_demo.sales_targets\nORDER BY value DESC'
    required true
    defaultValue '{dataToday:startOf year}'
  }
  parameter('region') {
    label 'Region'
    type 'string'
    control 'radio'
    choices 'SELECT DISTINCT "region" FROM "dash_demo"."sales_targets" WHERE "region" IS NOT NULL ORDER BY "region"'
  }
}
