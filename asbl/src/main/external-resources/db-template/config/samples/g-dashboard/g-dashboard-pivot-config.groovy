pivotTable('orderExplorer') {
  rows 'country'
  cols 'year'
  values 'revenue'
  aggregation 'sum'
  type 'heatmap'
  rowOrder 'value_z_to_a'
}
