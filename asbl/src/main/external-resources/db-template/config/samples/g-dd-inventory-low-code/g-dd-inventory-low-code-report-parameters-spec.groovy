reportParameters {
  parameter('warehouse') {
    type 'string'
    label 'Warehouse'
    control 'select'
    choices 'SELECT \'\' AS value, \'-- All warehouses --\' AS label UNION ALL SELECT w.name AS value, w.name AS label FROM dash_demo.warehouses w ORDER BY label'
  }
  parameter('belowReorderOnly') {
    type 'boolean'
    label 'Below reorder level only'
    defaultValue true
    control 'checkbox'
  }
  parameter('category') {
    type 'string'
    label 'Category'
    control 'multiselect'
    choices 'SELECT DISTINCT pr.category AS value, pr.category AS label FROM dash_demo.products pr ORDER BY label'
  }
}
