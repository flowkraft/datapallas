chart('chart_dd23-chart-distribution') {
  type 'bar'
  data {
    labelField 'bucket'
    datasets {
      dataset {
        field 'rows_in_bucket'
        label 'Rows'
      }
    }
  }
}
