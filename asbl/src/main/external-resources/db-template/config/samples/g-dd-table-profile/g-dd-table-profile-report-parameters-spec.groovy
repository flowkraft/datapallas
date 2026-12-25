reportParameters {
  parameter('tableName') {
    label 'Table'
    type 'string'
    control 'select'
    choices 'SELECT table_name\nFROM information_schema.tables\nWHERE table_schema = \'dash_demo\'\nORDER BY table_name'
    required true
    defaultValue 'support_tickets'
  }
  parameter('columnName') {
    label 'Column'
    type 'string'
    required true
    defaultValue 'priority'
  }
}
