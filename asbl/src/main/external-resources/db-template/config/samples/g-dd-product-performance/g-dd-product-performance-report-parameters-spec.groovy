reportParameters {
  parameter('category') {
    type 'string'
    label 'Category'
    required false
    control 'select'
    choices 'SELECT \'\' AS value, \'-- All categories --\' AS label UNION ALL SELECT DISTINCT category AS value, category AS label FROM dash_demo.products ORDER BY label'
  }
  parameter('topN') {
    type 'integer'
    label 'How many'
    defaultValue 10
    required true
    control 'select'
    choices {
      choice 5
      choice 10
      choice 25
    }
  }
}
