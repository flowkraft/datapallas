pivotTable('pivot_dd08-pivot-variance-by-region-month') {
  rows 'region'
  cols 'month'
  values 'variance_pct'
  aggregation 'sum'
  type 'heatmap'
  rowOrder 'value_z_to_a'
  colOrder 'key_a_to_z'
  rowTotals false
  colTotals false
}
