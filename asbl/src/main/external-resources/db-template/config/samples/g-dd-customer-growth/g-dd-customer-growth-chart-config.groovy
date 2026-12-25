chart('chart_dd09-chart-new-customers-per-month-by-channel') {
  type 'line'
  data {
    datasets {
      dataset {
        field 'count'
      }
    }
    labelField 'signup_date'
    seriesField 'channel'
  }
  sort 'name'
}


chart('chart_dd09-chart-segment-mix') {
  type 'doughnut'
  data {
    datasets {
      dataset {
        field 'count'
      }
    }
    labelField 'segment'
  }
}


chart('chart_dd09-chart-customers-by-lifetime-orders') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'customers'
      }
    }
    labelField 'lifetime_orders'
  }
}
