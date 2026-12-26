reportParameters {
  parameter('country') {
    label 'Country'
    type 'string'
    control 'select'
    choices 'SELECT DISTINCT "country" FROM "cube_demo"."shop_customers" WHERE "country" IS NOT NULL ORDER BY "country"'
  }
}
