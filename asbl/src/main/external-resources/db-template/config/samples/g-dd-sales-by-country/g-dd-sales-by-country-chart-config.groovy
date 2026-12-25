chart('chart_dd03-chart-average-order-value-by-country') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'average_order_value'
        label 'Average order'
      }
    }
    labelField 'country'
  }
  currency 'EUR'
}
