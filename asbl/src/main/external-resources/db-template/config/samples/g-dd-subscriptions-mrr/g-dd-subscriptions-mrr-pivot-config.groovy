pivotTable('pivot_dd15-pivot-subscriber-cohorts') {
  rows 'cohort'
  cols 'month'
  values 'retained_pct'
  aggregation 'average'
  type 'heatmap'
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'
  rowTotals false
  colTotals false
}
