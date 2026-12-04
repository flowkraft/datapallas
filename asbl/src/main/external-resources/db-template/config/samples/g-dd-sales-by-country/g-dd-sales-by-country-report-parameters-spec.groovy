reportParameters {
  parameter('region') {
    type 'string'
    label 'Region'
    required false
    control 'radio'
    choices 'SELECT \'\' AS value, \'-- All regions --\' AS label UNION ALL SELECT DISTINCT region AS value, region AS label FROM dash_demo.geo_cities ORDER BY label'
  }
  parameter('countries') {
    type 'string'
    label 'Countries'
    required false
    control 'multiselect'
    choices 'SELECT DISTINCT country AS value, country AS label FROM dash_demo.geo_cities ORDER BY label'
  }
}
