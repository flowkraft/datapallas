reportParameters {
  parameter('channel') {
    type 'string'
    label 'Channel'
    required false
    control 'select'
    choices 'SELECT \'\' AS value, \'-- All channels --\' AS label UNION ALL SELECT DISTINCT channel AS value, channel AS label FROM dash_demo.orders ORDER BY label'
  }
}
