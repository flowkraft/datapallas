reportParameters {
  parameter('customerId') {
    type 'integer'
    label 'Customer'
    defaultValue '1017'
    required true
    control 'select'
    choices 'SELECT c.customer_id AS value, c.name AS label FROM dash_demo.customers c ORDER BY c.name, c.customer_id'
    searchable true
  }
}
