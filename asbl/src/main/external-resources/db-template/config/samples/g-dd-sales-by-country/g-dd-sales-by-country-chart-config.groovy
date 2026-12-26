chart('chart_dd03-chart-average-order-value-by-country') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'total_amount_avg'
        label 'Average order'
      }
    }
    labelField 'city_country'
  }
}
