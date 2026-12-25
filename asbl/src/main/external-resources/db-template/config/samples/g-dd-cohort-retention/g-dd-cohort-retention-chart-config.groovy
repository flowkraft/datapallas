chart('chart_dd10-chart-retention-curve') {
  type 'line'
  data {
    datasets {
      dataset {
        field 'retention_pct'
      }
    }
    labelField 'month_since_signup'
    seriesField 'cohort_group'
  }
}
