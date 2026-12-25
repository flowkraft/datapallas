chart('chart_dd06-chart-orders-by-month-of-year') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'count'
        label 'Orders'
      }
    }
    labelField 'order_ts'
  }
  sort 'name'
  columnFormats {
    order_ts {
      dateUnit 'month-of-year'
    }
  }
}


chart('chart_dd06-chart-average-by-day-of-month') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'avg_orders'
        label 'Average orders'
      }
    }
    labelField 'day_of_month'
  }
}


chart('chart_dd06-chart-daily-orders-black-friday') {
  type 'line'
  data {
    datasets {
      dataset {
        field 'count'
        label 'Orders'
      }
    }
    labelField 'order_ts'
  }
  sort 'name'
}
