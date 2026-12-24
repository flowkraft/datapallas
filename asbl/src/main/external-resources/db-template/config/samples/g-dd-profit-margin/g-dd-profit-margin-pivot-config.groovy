pivotTable('pivot_dd16-pivot-margin-by-category-quarter') {
  rows 'Category'
  cols 'OrderedAt'
  values 'MarginPct'
  type 'heatmap'
  rowOrder 'key_a_to_z'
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
