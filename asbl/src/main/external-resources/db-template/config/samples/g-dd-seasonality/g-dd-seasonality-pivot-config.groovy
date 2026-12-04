pivotTable('pivot_dd06-pivot-weekday-hour') {
  rows 'weekday'
  cols 'hour_of_day'
  values 'orders'
  aggregation 'sum'
  type 'heatmap'
  rowOrder 'value_z_to_a'
  colOrder 'key_a_to_z'
  rowTotals false
  colTotals false
}
