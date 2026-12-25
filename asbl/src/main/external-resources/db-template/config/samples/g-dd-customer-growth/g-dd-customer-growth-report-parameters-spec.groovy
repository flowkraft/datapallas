reportParameters {
  parameter('segment') {
    label 'Segment'
    type 'string'
    control 'radio'
    choices 'SELECT DISTINCT "segment" FROM "dash_demo"."customers" WHERE "segment" IS NOT NULL ORDER BY "segment"'
  }
  parameter('acquisitionChannel') {
    label 'Acquisition channel'
    type 'string'
    control 'multiselect'
    choices 'SELECT DISTINCT "acquisition_channel" FROM "dash_demo"."customers" WHERE "acquisition_channel" IS NOT NULL ORDER BY "acquisition_channel"'
  }
}
