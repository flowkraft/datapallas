pivotTable('pivot_dd21-pivot-tickets-weekday-hour') {
  rows 'opened_ts'
  cols 'opened_hour'
  values 'count'
  type 'heatmap'
  colTotals false
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'
  fieldList false
  columnFormats {
    opened_ts {
      dateUnit 'day-of-week'
    }
    opened_hour {
      dateUnit 'hour-of-day'
    }
  }
}
