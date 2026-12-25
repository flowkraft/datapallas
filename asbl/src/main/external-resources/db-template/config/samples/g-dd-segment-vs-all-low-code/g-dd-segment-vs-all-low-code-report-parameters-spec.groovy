reportParameters {
  parameter('country') {
    label 'Country'
    type 'string'
    control 'select'
    choices 'SELECT g.country\nFROM dash_demo.orders o\nJOIN dash_demo.geo_cities g ON g.city_id = o.city_id\nGROUP BY g.country\nHAVING count(*) >= 400\nORDER BY g.country'
    required true
    defaultValue 'Poland'
  }
}
