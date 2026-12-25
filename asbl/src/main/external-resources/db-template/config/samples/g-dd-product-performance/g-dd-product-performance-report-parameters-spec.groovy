reportParameters {
  parameter('category') {
    label 'Category'
    type 'string'
    control 'select'
    choices 'SELECT DISTINCT "category" FROM "dash_demo"."products" WHERE "category" IS NOT NULL ORDER BY "category"'
  }
  parameter('topN') {
    label 'How many'
    type 'integer'
    control 'select'
    choices {
      choice 5
      choice 10
      choice 25
    }
    defaultValue 10
    required true
  }
}
