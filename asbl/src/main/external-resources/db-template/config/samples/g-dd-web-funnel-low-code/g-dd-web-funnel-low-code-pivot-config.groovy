pivotTable('pivot_dd12-pivot-sessions-weekday-hour') {
  type 'heatmap'
  rows 'weekday'
  cols 'hour_of_day'
  values 'sessions'
  colTotals false
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'
  fieldList false
}
