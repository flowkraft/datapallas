reportParameters {
  parameter('channel') {
    label 'Channel'
    type 'string'
    control 'select'
    choices 'SELECT DISTINCT "channel" FROM "dash_demo"."orders" WHERE "channel" IS NOT NULL ORDER BY "channel"'
  }
}
