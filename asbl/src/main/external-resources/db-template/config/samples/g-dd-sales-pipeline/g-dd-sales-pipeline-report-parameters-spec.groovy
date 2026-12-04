reportParameters {
  parameter('repEmployeeId') {
    type 'string'
    label 'Rep'
    required false
    control 'select'
    choices 'SELECT \'\' AS value, \'-- All reps --\' AS label UNION ALL SELECT DISTINCT e.employee_id::VARCHAR AS value, e.name AS label FROM dash_demo.rep_quotas q JOIN dash_demo.employees e ON e.employee_id = q.employee_id ORDER BY label'
  }
  parameter('closeFrom') {
    type 'date'
    label 'Closing from'
    defaultValue '{dataToday:startOf quarter}'
    required false
    control 'date'
  }
  parameter('closeTo') {
    type 'date'
    label 'Closing to'
    defaultValue '{dataToday:endOf quarter}'
    required false
    control 'date'
  }
}
