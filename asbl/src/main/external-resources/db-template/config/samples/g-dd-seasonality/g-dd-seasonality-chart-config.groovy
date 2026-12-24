chart('chart_dd06-chart-orders-by-month-of-year') {
  type 'bar'
  data {
    labelField 'order_ts'
    datasets {
      dataset {
        field 'order_id_count'
        label 'Orders'
      }
    }
  }
  columnFormats {
    order_ts {
      dateUnit 'month-of-year'
    }
  }
}


chart('chart_dd06-chart-average-by-day-of-month') {
  type 'bar'
  data {
    labelField 'day_of_month'
    datasets {
      dataset {
        field 'avg_orders'
        label 'Average orders'
      }
    }
  }
}


chart('chart_dd06-chart-daily-orders-black-friday') {
  type 'line'
  data {
    labelField 'day'
    datasets {
      dataset {
        field 'orders'
        label 'Orders'
      }
    }
  }
}
