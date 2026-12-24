chart('chart_dd13-chart-billed-per-month-by-status') {
  type 'bar'
  currency 'EUR'
  stacked true
  data {
    labelField 'IssuedAt'
    datasets {
      dataset {
        field 'Billed'
        label 'Billed'
      }
    }
    seriesField 'Status'
  }
}


chart('chart_dd13-chart-billed-by-source') {
  type 'doughnut'
  data {
    datasets {
      dataset {
        field 'billed_sum_pct'
        label 'Share of billing %'
      }
    }
    labelField 'source'
  }
}


chart('chart_dd13-chart-top-10-customers-by-billed') {
  type 'row'
  currency 'EUR'
  data {
    labelField 'Customer'
    datasets {
      dataset {
        field 'Billed'
        label 'Billed'
      }
    }
  }
}
