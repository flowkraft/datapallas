reportParameters {
  parameter('repEmployeeId') {
    label 'Rep'
    type 'integer'
    control 'select'
    choices 'SELECT DISTINCT e.employee_id, e.name\nFROM dash_demo.rep_quotas q\nJOIN dash_demo.employees e ON e.employee_id = q.employee_id\nORDER BY e.name'
  }
  parameter('closeFrom') {
    label 'Closing from'
    type 'date'
    defaultValue '{dataToday:startOf quarter}'
  }
  parameter('closeTo') {
    label 'Closing to'
    type 'date'
    defaultValue '{dataToday:endOf quarter}'
  }
}
