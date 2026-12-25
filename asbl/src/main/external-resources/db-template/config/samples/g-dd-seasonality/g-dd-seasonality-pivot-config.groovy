pivotTable('pivot_dd06-pivot-weekday-hour') {
  rows 'order_ts'
  cols 'order_hour'
  values 'count'
  type 'heatmap'
  rowTotals false
  colTotals false
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'
  fieldList false
  columnFormats {
    order_ts {
      dateUnit 'day-of-week'
    }
    order_hour {
      dateUnit 'hour-of-day'
    }
  }
}
