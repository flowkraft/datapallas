reportParameters {
  parameter('team') {
    label 'Team'
    type 'string'
    control 'radio'
    choices 'SELECT DISTINCT "team" FROM "dash_demo"."support_agents" WHERE "team" IS NOT NULL ORDER BY "team"'
  }
  parameter('dateFrom') {
    label 'Period'
    type 'date'
    control 'dateRange'
    required true
    defaultValue '{dataToday:minus 11 months, startOf month}'
  }
  parameter('dateTo') {
    label 'To'
    type 'date'
    required true
    defaultValue '{dataToday}'
  }
}
