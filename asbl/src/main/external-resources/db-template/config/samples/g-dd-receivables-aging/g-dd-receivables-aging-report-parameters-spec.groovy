reportParameters {
  parameter('minAmount') {
    label 'Minimum amount'
    type 'decimal'
    required true
    defaultValue 0
  }
  parameter('accountManagerId') {
    label 'Account manager'
    type 'integer'
    control 'select'
    choices 'SELECT e.employee_id, e.name\nFROM dash_demo.employees e\nWHERE EXISTS (SELECT 1 FROM dash_demo.customers c WHERE c.account_manager_id = e.employee_id)\nORDER BY e.name'
  }
}
