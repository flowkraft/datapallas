chart('chart_dd03-chart-average-order-value-by-country') {
  type 'row'
  currency 'EUR'
  data {
    labelField 'country'
    datasets {
      dataset {
        field 'average_order_value'
        label 'Average order'
      }
    }
  }
}
