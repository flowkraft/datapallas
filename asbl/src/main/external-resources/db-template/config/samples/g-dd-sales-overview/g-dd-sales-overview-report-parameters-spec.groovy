reportParameters {
  parameter('dateFrom') {
    label 'From'
    type 'date'
    defaultValue '{dataToday:minus 1 year, startOf year}'
  }
  parameter('dateTo') {
    label 'To'
    type 'date'
    defaultValue '{dataToday}'
  }
  parameter('country') {
    label 'Country'
    type 'string'
    control 'select'
    choices 'SELECT DISTINCT "country_code", "country" FROM "dash_demo"."geo_cities" WHERE "country_code" IS NOT NULL ORDER BY "country"'
  }
  parameter('channel') {
    label 'Channel'
    type 'string'
    control 'multiselect'
    choices 'SELECT DISTINCT "channel" FROM "dash_demo"."orders" WHERE "channel" IS NOT NULL ORDER BY "channel"'
  }
}
