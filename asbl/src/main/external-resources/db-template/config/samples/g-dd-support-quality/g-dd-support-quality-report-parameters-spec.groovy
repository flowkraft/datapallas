reportParameters {
  parameter('team') {
    type 'string'
    label 'Team'
    required false
    control 'radio'
    choices 'SELECT \'\' AS value, \'-- All teams --\' AS label UNION ALL SELECT DISTINCT sa.team AS value, sa.team AS label FROM dash_demo.support_agents sa ORDER BY label'
  }
  parameter('dateFrom') {
    type 'date'
    label 'From'
    defaultValue '{dataToday:minus 11 months, startOf month}'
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
}
