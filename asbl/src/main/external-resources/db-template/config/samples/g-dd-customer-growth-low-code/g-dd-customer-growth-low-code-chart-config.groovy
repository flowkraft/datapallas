chart('chart_dd09-chart-new-customers-per-month-by-channel') {
  type 'line'
  data {
    labelField 'signup_date'
    datasets {
      dataset {
        field 'customer_id_count'
        label 'New customers'
      }
    }
    seriesField 'channel'
  }
}


chart('chart_dd09-chart-segment-mix') {
  type 'doughnut'
  data {
    datasets {
      dataset {
        field 'customer_id_count'
        label 'Customers'
      }
    }
    labelField 'segment'
  }
}


chart('chart_dd09-chart-customers-by-lifetime-orders') {
  type 'bar'
  data {
    labelField 'lifetime_orders'
    datasets {
      dataset {
        field 'customers'
        label 'Customers'
      }
    }
  }
}
