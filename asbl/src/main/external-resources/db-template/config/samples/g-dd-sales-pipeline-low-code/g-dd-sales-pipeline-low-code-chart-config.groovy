chart('chart_dd07-chart-deals-by-stage') {
  type 'funnel'
  data {
    datasets {
      dataset {
        field 'count'
      }
    }
    labelField 'stage'
  }
}


chart('chart_dd07-chart-win-rate-by-lead-source') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'pct_of_rows_won'
        label 'Win rate %'
      }
    }
    labelField 'lead_source'
  }
}
