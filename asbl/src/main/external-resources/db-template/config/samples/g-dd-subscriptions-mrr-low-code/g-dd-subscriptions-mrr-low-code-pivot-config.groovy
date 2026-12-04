pivotTable('pivot_dd15-pivot-subscriber-cohorts') {
  aggregation 'average'
  type 'heatmap'
  rows 'cohort'
  cols 'month'
  values 'retained_pct'
  rowTotals false
  colTotals false
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'
}
