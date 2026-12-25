reportParameters {
  parameter('dateFrom') {
    label 'From'
    type 'date'
    required true
    defaultValue '{dataToday:minus 11 months, startOf month}'
  }
  parameter('dateTo') {
    label 'To'
    type 'date'
    required true
    defaultValue '{dataToday}'
  }
  parameter('device') {
    label 'Device'
    type 'string'
    control 'multiselect'
    choices 'SELECT DISTINCT "device" FROM "dash_demo"."web_sessions" WHERE "device" IS NOT NULL ORDER BY "device"'
  }
}
