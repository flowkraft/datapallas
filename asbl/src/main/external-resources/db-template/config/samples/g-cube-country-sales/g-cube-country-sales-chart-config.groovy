chart('chart_orders-channel') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'Orders'
      }
    }
    labelField 'Channel'
  }
  sort 'largest'
}
