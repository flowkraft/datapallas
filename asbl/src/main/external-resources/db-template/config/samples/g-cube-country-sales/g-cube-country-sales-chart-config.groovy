chart('chart_orders-channel') {
  type 'bar'
  data {
    labelField 'Channel'
    datasets {
      dataset {
        field 'Orders'
        label 'Orders'
      }
    }
  }
}
