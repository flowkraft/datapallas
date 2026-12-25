reportParameters {
  parameter('region') {
    label 'Region'
    type 'string'
    control 'radio'
    choices 'SELECT DISTINCT "region" FROM "dash_demo"."geo_cities" WHERE "region" IS NOT NULL ORDER BY "region"'
  }
  parameter('countries') {
    label 'Countries'
    type 'string'
    control 'multiselect'
    choices 'SELECT DISTINCT "country" FROM "dash_demo"."geo_cities" WHERE "country" IS NOT NULL ORDER BY "country"'
  }
}
