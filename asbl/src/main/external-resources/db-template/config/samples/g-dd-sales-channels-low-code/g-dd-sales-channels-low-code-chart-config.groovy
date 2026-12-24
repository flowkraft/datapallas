chart('chart_dd04-chart-revenue-mix-by-channel') {
  type 'pie'
  currency 'EUR'
  data {
    labelField 'channel'
    datasets {
      dataset {
        field 'total_amount_sum'
        label 'Revenue'
      }
    }
  }
}


chart('chart_dd04-chart-average-order-value-per-channel') {
  type 'bar'
  currency 'EUR'
  data {
    datasets {
      dataset {
        field 'total_amount_avg'
        label 'Average order'
      }
    }
    labelField 'channel'
  }
}


chart('chart_dd04-chart-channel-share-per-month') {
  type 'area'
  data {
    labelField 'month'
    datasets {
      dataset {
        field 'share_pct'
        label 'Share of orders %'
      }
    }
    seriesField 'channel'
  }
}
