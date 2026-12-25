chart('chart_dd21-chart-created-vs-resolved-per-week') {
  type 'line'
  data {
    datasets {
      dataset {
        field 'created'
      }
      dataset {
        field 'resolved'
      }
    }
    labelField 'week'
  }
}


chart('chart_dd21-chart-open-backlog-by-priority') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'open_tickets'
      }
    }
    labelField 'age_band'
    seriesField 'priority'
  }
  stacked true
}
