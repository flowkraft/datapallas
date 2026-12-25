reportParameters {
  parameter('status') {
    label 'Status'
    type 'string'
    control 'multiselect'
    choices 'SELECT DISTINCT "status" FROM "dash_demo"."invoices" WHERE "status" IS NOT NULL ORDER BY "status"'
  }
  parameter('customerId') {
    label 'Customer'
    type 'integer'
    control 'select'
    choices 'SELECT c.customer_id, c.name\nFROM dash_demo.customers c\nWHERE EXISTS (SELECT 1 FROM dash_demo.invoices i WHERE i.customer_id = c.customer_id)\nORDER BY c.name'
  }
  parameter('issuedFrom') {
    label 'Issued'
    type 'date'
    control 'dateRange'
    required true
    defaultValue '{dataToday:startOf year}'
  }
  parameter('issuedTo') {
    label 'To'
    type 'date'
    required true
    defaultValue '{dataToday}'
  }
}
