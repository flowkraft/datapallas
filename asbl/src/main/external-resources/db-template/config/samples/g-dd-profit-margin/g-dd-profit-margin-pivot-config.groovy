pivotTable('pivot_dd16-pivot-margin-by-category-quarter') {
  rows 'Category'
  cols 'OrderedAt'
  values 'MarginPct'
  type 'heatmap'
  rowOrder 'value_z_to_a'
  colOrder 'key_a_to_z'
  fieldList false
  columnFormats {
    OrderedAt {
      dateUnit 'quarter'
    }
    MarginPct {
      format 'percent'
    }
  }
  columnTitles {
    OrderedAt 'Ordered'
    MarginPct 'Margin %'
  }
}
