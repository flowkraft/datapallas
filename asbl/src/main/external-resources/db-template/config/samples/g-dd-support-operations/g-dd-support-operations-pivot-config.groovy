pivotTable('pivot_dd21-pivot-tickets-weekday-hour') {
  rows 'weekday'
  cols 'hour_of_day'
  values 'tickets'
  aggregation 'sum'
  type 'heatmap'
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'
  rowTotals true
  colTotals false
}
