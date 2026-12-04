reportParameters {
  parameter('dateFrom') {
    type 'date'
    label 'From'
    defaultValue '{dataToday:minus 1 year, startOf year}'
    required false
    control 'date'
  }
  parameter('dateTo') {
    type 'date'
    label 'To'
    defaultValue '{dataToday}'
    required false
    control 'date'
  }
  parameter('country') {
    type 'string'
    label 'Country'
    required false
    control 'select'
    choices 'SELECT \'\' AS value, \'-- All countries --\' AS label UNION ALL SELECT DISTINCT country_code AS value, country AS label FROM dash_demo.geo_cities ORDER BY label'
  }
  parameter('channel') {
    type 'string'
    label 'Channel'
    required false
    control 'multiselect'
    choices 'SELECT DISTINCT channel AS value, channel AS label FROM dash_demo.orders ORDER BY label'
  }
}
