reportParameters {
  parameter('warehouse') {
    label 'Warehouse'
    type 'string'
    control 'select'
    choices 'SELECT DISTINCT "name" FROM "dash_demo"."warehouses" WHERE "name" IS NOT NULL ORDER BY "name"'
  }
  parameter('belowReorderOnly') {
    label 'Below reorder level only'
    type 'boolean'
    defaultValue true
  }
  parameter('category') {
    label 'Category'
    type 'string'
    control 'multiselect'
    choices 'SELECT DISTINCT "category" FROM "dash_demo"."products" WHERE "category" IS NOT NULL ORDER BY "category"'
  }
}
