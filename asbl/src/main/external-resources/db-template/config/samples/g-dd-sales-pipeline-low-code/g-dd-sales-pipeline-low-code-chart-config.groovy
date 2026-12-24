chart('chart_dd07-chart-deals-by-stage') {
  type 'funnel'
  data {
    labelField 'stage'
    datasets {
      dataset {
        field 'deals'
        label 'Deals'
      }
    }
  }
}


chart('chart_dd07-chart-win-rate-by-lead-source') {
  type 'bar'
  data {
    labelField 'lead_source'
    datasets {
      dataset {
        field 'win_rate_pct'
        label 'Win rate %'
      }
    }
  }
}
