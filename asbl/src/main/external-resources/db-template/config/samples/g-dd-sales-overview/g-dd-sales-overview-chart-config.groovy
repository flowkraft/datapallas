chart('chart_dd02-chart-revenue-per-month') {
  type 'line'
  data {
    datasets {
      dataset {
        field 'total_amount_sum'
        label 'Revenue'
      }
    }
    labelField 'order_ts'
  }
  sort 'name'
}


chart('chart_dd02-chart-revenue-by-category') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'revenue'
      }
    }
    labelField 'category'
  }
}


chart('chart_dd02-chart-revenue-by-channel') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'total_amount_sum'
        label 'Revenue'
      }
    }
    labelField 'channel'
  }
}
