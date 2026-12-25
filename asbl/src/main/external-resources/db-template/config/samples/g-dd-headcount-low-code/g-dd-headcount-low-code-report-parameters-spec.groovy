reportParameters {
  parameter('department') {
    label 'Department'
    type 'string'
    control 'select'
    choices 'SELECT DISTINCT "name" FROM "dash_demo"."departments" WHERE "name" IS NOT NULL ORDER BY "name"'
  }
  parameter('country') {
    label 'Country'
    type 'string'
    control 'select'
    choices 'SELECT DISTINCT g.country\nFROM dash_demo.employees e\nJOIN dash_demo.geo_cities g ON g.city_id = e.city_id\nORDER BY g.country'
  }
}
