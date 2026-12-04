reportParameters {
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
  parameter('device') {
    type 'string'
    label 'Device'
    required false
    control 'multiselect'
    choices 'SELECT DISTINCT device AS value, device AS label FROM dash_demo.web_sessions ORDER BY label'
  }
}
