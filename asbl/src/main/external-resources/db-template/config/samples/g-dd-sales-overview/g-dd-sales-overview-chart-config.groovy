chart('chart_dd02-chart-revenue-per-month') {
  type 'line'
  currency 'EUR'
  data {
    labelField 'order_ts'
    datasets {
      dataset {
        field 'total_amount_sum'
        label 'Revenue'
      }
    }
  }
}


chart('chart_dd02-chart-revenue-by-category') {
  type 'row'
  currency 'EUR'
  data {
    labelField 'category'
    datasets {
      dataset {
        field 'revenue'
        label 'Revenue'
      }
    }
  }
}


chart('chart_dd02-chart-revenue-by-channel') {
  type 'row'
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
