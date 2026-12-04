reportParameters {
  parameter('minAmount') {
    type 'decimal'
    label 'Minimum amount'
    defaultValue 0
    required true
    control 'text'
  }
  parameter('accountManagerId') {
    type 'integer'
    label 'Account manager'
    required false
    control 'select'
    choices 'SELECT \'\' AS value, \'-- All managers --\' AS label UNION ALL SELECT CAST(e.employee_id AS VARCHAR) AS value, e.name AS label FROM dash_demo.employees e WHERE EXISTS (SELECT 1 FROM dash_demo.customers c WHERE c.account_manager_id = e.employee_id) ORDER BY label'
  }
}
