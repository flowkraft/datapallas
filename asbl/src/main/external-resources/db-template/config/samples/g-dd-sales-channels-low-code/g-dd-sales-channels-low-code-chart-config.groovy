chart('chart_dd04-chart-revenue-mix-by-channel') {
  type 'pie'
  data {
    datasets {
      dataset {
        field 'total_amount_sum'
      }
    }
    labelField 'channel'
  }
  currency 'EUR'
}


chart('chart_dd04-chart-average-order-value-per-channel') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'total_amount_avg'
        label 'Average order'
      }
    }
    labelField 'channel'
  }
  currency 'EUR'
}


chart('chart_dd04-chart-channel-share-per-month') {
  type 'area'
  data {
    datasets {
      dataset {
        field 'count'
      }
    }
    labelField 'order_ts'
    seriesField 'channel'
  }
  sort 'name'
  stacked 'percent'
}
