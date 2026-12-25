pivotTable('pivot_dd12-pivot-sessions-weekday-hour') {
  rows 'started_ts'
  cols 'started_hour'
  values 'count'
  type 'heatmap'
  colTotals false
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'
  fieldList false
  columnFormats {
    started_ts {
      dateUnit 'day-of-week'
    }
    started_hour {
      dateUnit 'hour-of-day'
    }
  }
}
