chart('chart_dd12-chart-funnel') {
  type 'funnel'
  data {
    datasets {
      dataset {
        field 'sessions'
      }
    }
    labelField 'step'
  }
}


chart('chart_dd12-chart-sessions-per-week-by-device') {
  type 'line'
  data {
    datasets {
      dataset {
        field 'count'
      }
    }
    labelField 'started_ts'
    seriesField 'device'
  }
  sort 'name'
}


chart('chart_dd12-chart-mobile-checkout-per-month') {
  type 'line'
  data {
    datasets {
      dataset {
        field 'to_purchase_avg'
        label 'Checkout to purchase %'
      }
    }
    labelField 'started_ts'
  }
  sort 'name'
}


chart('chart_dd12-chart-conversion-by-traffic-source') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'conversion_avg'
        label 'Conversion %'
      }
    }
    labelField 'traffic_source'
  }
}
