chart('chart_dd11-chart-orders-per-month') {
  type 'combo'
  data {
    datasets {
      dataset {
        field 'count'
        label 'Orders'
      }
      dataset {
        field 'total_amount_sum'
        yAxisID 'y1'
        label 'Revenue'
      }
    }
    labelField 'order_ts'
  }
  sort 'name'
  currency 'EUR'
}


chart('chart_dd11-chart-spend-by-category') {
  type 'doughnut'
  data {
    datasets {
      dataset {
        field 'spend'
      }
    }
    labelField 'category'
  }
  currency 'EUR'
}
