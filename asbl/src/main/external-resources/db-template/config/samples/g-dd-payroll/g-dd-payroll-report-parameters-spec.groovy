reportParameters {
  parameter('period') {
    label 'Period'
    type 'date'
    control 'select'
    choices 'SELECT DISTINCT CAST(period_month AS VARCHAR) AS value, strftime(period_month, \'%Y-%m\') AS label\nFROM dash_demo.payroll_lines\nORDER BY value DESC'
    required true
    defaultValue '{dataToday:startOf month}'
  }
  parameter('department') {
    label 'Department'
    type 'string'
    control 'multiselect'
    choices 'SELECT DISTINCT "name" FROM "dash_demo"."departments" WHERE "name" IS NOT NULL ORDER BY "name"'
  }
}
