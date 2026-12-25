chart('chart_dd15-chart-waterfall-mrr-movement') {
  type 'waterfall'
  data {
    datasets {
      dataset {
        field 'mrr_delta'
      }
    }
    labelField 'movement'
  }
  currency 'EUR'
}


chart('chart_dd15-chart-churn-reasons') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'count'
        label 'Subscribers'
      }
    }
    labelField 'cancel_reason'
  }
}


chart('chart_dd15-chart-mrr-by-plan') {
  type 'area'
  data {
    datasets {
      dataset {
        field 'mrr'
      }
    }
    labelField 'month'
    seriesField 'plan'
  }
  currency 'EUR'
}
