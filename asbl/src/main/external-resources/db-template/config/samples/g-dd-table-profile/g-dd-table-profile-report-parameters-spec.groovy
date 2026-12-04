reportParameters {
  parameter('tableName') {
    type 'string'
    label 'Table'
    defaultValue 'support_tickets'
    required true
    control 'select'
    choices 'SELECT table_name AS value, table_name AS label FROM information_schema.tables WHERE table_schema = \'dash_demo\' ORDER BY label'
  }
  parameter('columnName') {
    type 'string'
    label 'Column'
    defaultValue 'priority'
    required true
    control 'text'
  }
}
