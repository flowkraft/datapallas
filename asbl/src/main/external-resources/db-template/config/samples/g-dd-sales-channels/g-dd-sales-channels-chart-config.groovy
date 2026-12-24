chart('chart_dd04-chart-revenue-mix-by-channel') {
  type 'pie'
  currency 'EUR'
  data {
    labelField 'channel'
    datasets {
      dataset {
        field 'revenue'
        label 'Revenue'
      }
    }
  }
}


chart('chart_dd04-chart-average-order-value-per-channel') {
  type 'bar'
  currency 'EUR'
  data {
    labelField 'channel'
    datasets {
      dataset {
        field 'avg_order_value'
        label 'Average order'
      }
    }
  }
}


chart('chart_dd04-chart-channel-share-per-month') {
  type 'area'
  data {
    labelField 'month'
    seriesField 'channel'
    datasets {
      dataset {
        field 'share_pct'
        label 'Share of orders %'
      }
    }
  }
}
