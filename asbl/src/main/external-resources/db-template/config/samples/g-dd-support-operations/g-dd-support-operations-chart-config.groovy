chart('chart_dd21-chart-created-vs-resolved-per-week') {
  type 'line'
  data {
    labelField 'week'
    datasets {
      dataset {
        field 'created'
        label 'Created'
      }
      dataset {
        field 'resolved'
        label 'Resolved'
      }
    }
  }
}


chart('chart_dd21-chart-open-backlog-by-priority') {
  type 'bar'
  stacked true
  data {
    labelField 'age_band'
    seriesField 'priority'
    datasets {
      dataset {
        field 'open_tickets'
        label 'Open tickets'
      }
    }
  }
}
