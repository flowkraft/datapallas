reportParameters {
  parameter('country') {
    type 'string'
    label 'Country'
    defaultValue '*'
    required false
    control 'select'
    choices 'SELECT \'*\' AS value, \'All countries\' AS label UNION ALL SELECT DISTINCT country AS value, country AS label FROM cube_demo.shop_customers WHERE country IS NOT NULL ORDER BY 1'
  }
}
