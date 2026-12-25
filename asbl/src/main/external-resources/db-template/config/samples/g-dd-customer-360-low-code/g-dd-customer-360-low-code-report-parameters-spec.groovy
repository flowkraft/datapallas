reportParameters {
  parameter('customerId') {
    label 'Customer'
    type 'integer'
    control 'select'
    choices 'SELECT DISTINCT "customer_id", "name" FROM "dash_demo"."customers" WHERE "customer_id" IS NOT NULL ORDER BY "name"'
    required true
    defaultValue 1017
  }
}
