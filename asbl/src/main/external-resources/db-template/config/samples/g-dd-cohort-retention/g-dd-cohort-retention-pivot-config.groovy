pivotTable('pivot_dd10-pivot-cohorts') {
  rows 'cohort'
  cols 'periods_since_signup'
  values 'retention_pct'
  aggregation 'sum'
  type 'heatmap'
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'
  rowTotals false
  colTotals false
}
