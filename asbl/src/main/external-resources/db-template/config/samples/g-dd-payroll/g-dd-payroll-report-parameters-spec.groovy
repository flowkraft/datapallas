reportParameters {
  parameter('period') {
    type 'string'
    label 'Period'
    defaultValue '2026-09'
    required true
    control 'select'
    choices 'SELECT DISTINCT strftime(pl.period_month, \'%Y-%m\') AS value, strftime(pl.period_month, \'%Y-%m\') AS label FROM dash_demo.payroll_lines pl ORDER BY value DESC'
  }
  parameter('department') {
    type 'string'
    label 'Department'
    required false
    control 'multiselect'
    choices 'SELECT d.name AS value, d.name AS label FROM dash_demo.departments d ORDER BY d.name'
  }
}
