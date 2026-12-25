chart('chart_dd01-chart-revenue-vs-target') {
  type 'combo'
  data {
    datasets {
      dataset {
        field 'revenue'
      }
      dataset {
        field 'revenue_target'
        label 'Target'
      }
    }
    labelField 'month'
  }
  currency 'EUR'
}
