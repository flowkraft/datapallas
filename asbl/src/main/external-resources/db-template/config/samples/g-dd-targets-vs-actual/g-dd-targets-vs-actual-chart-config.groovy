chart('chart_dd08-chart-monthly-revenue-vs-target') {
  type 'combo'
  data {
    datasets {
      dataset {
        field 'actual'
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
