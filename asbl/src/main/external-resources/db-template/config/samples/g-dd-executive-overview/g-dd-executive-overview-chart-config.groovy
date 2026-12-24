chart('chart_dd01-chart-revenue-vs-target') {
  type 'combo'
  currency 'EUR'
  data {
    labelField 'month'
    datasets {
      dataset {
        field 'revenue'
        label 'Revenue'
      }
      dataset {
        field 'revenue_target'
        label 'Target'
      }
    }
  }
}
