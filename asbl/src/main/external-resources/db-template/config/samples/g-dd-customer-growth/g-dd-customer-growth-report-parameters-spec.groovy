reportParameters {
  parameter('segment') {
    type 'string'
    label 'Segment'
    required false
    control 'radio'
    choices 'SELECT \'\' AS value, \'-- All segments --\' AS label UNION ALL SELECT DISTINCT segment AS value, segment AS label FROM dash_demo.customers ORDER BY label'
  }
  parameter('acquisitionChannel') {
    type 'string'
    label 'Acquisition channel'
    required false
    control 'multiselect'
    choices 'SELECT DISTINCT acquisition_channel AS value, acquisition_channel AS label FROM dash_demo.customers ORDER BY label'
  }
}
