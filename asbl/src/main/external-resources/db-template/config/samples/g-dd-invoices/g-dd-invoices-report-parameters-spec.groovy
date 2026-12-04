reportParameters {
  parameter('status') {
    type 'string'
    label 'Status'
    required false
    control 'multiselect'
    choices 'SELECT DISTINCT status AS value, status AS label FROM dash_demo.invoices ORDER BY label'
  }
  parameter('customerId') {
    type 'integer'
    label 'Customer'
    required false
    control 'select'
    choices 'SELECT \'\' AS value, \'-- All customers --\' AS label UNION ALL SELECT CAST(c.customer_id AS VARCHAR) AS value, c.name AS label FROM dash_demo.customers c WHERE EXISTS (SELECT 1 FROM dash_demo.invoices i WHERE i.customer_id = c.customer_id) ORDER BY label'
  }
  parameter('issuedFrom') {
    type 'date'
    label 'Issued from'
    defaultValue '{dataToday:startOf year}'
    required true
    control 'date'
  }
  parameter('issuedTo') {
    type 'date'
    label 'Issued to'
    defaultValue '{dataToday}'
    required true
    control 'date'
  }
}
