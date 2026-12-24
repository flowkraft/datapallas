chart('chart_dd15-chart-waterfall-mrr-movement') {
  type 'waterfall'
  currency 'EUR'
  data {
    labelField 'movement'
    datasets {
      dataset {
        field 'mrr_delta'
        label 'MRR movement'
      }
    }
  }
}


chart('chart_dd15-chart-churn-reasons') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'subscription_id_count'
        label 'Subscribers'
      }
    }
    labelField 'cancel_reason'
  }
}


chart('chart_dd15-chart-mrr-by-plan') {
  type 'area'
  currency 'EUR'
  data {
    labelField 'month'
    datasets {
      dataset {
        field 'mrr'
        label 'MRR'
      }
    }
    seriesField 'plan'
  }
}
