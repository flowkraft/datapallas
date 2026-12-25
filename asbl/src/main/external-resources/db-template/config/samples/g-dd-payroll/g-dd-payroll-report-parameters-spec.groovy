reportParameters {
  parameter('period') {
    label 'Period'
    type 'string'
    control 'select'
    choices 'SELECT DISTINCT strftime(period_month, \'%Y-%m\') AS month\nFROM dash_demo.payroll_lines\nORDER BY month DESC'
    required true
    defaultValue '2026-09'
  }
  parameter('department') {
    label 'Department'
    type 'string'
    control 'multiselect'
    choices 'SELECT DISTINCT "name" FROM "dash_demo"."departments" WHERE "name" IS NOT NULL ORDER BY "name"'
  }
}
