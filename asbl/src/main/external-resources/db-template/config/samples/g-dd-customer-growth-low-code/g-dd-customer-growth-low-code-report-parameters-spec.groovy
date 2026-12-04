reportParameters {
  parameter('segment') {
    type 'string'
    label 'Segment'
    control 'radio'
    choices 'SELECT \'\' AS value, \'-- All segments --\' AS label UNION ALL SELECT DISTINCT segment AS value, segment AS label FROM dash_demo.customers ORDER BY label'
  }
  parameter('acquisitionChannel') {
    type 'string'
    label 'Acquisition channel'
    control 'multiselect'
    choices 'SELECT DISTINCT acquisition_channel AS value, acquisition_channel AS label FROM dash_demo.customers ORDER BY label'
  }
}
