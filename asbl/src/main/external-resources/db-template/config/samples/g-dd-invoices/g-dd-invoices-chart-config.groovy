chart('chart_dd13-chart-billed-per-month-by-status') {
  type 'bar'
  currency 'EUR'
  stacked true
  data {
    labelField 'IssuedAt'
    seriesField 'Status'
    datasets {
      dataset {
        field 'Billed'
        label 'Billed'
      }
    }
  }
}


chart('chart_dd13-chart-billed-by-source') {
  type 'doughnut'
  data {
    labelField 'source'
    datasets {
      dataset {
        field 'billed_sum_pct'
        label 'Share of billing %'
      }
    }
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
