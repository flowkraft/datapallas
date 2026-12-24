chart('chart_dd11-chart-orders-per-month') {
  type 'combo'
  currency 'EUR'
  data {
    labelField 'month'
    datasets {
      dataset {
        field 'orders'
        label 'Orders'
      }
      dataset {
        field 'revenue'
        label 'Revenue'
        yAxisID 'y1'
      }
    }
  }
}


chart('chart_dd11-chart-spend-by-category') {
  type 'doughnut'
  currency 'EUR'
  data {
    labelField 'category'
    datasets {
      dataset {
        field 'spend'
        label 'Spend'
      }
    }
  }
}
