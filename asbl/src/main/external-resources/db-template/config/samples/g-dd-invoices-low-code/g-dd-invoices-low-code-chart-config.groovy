chart('chart_dd13-chart-billed-per-month-by-status') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'Billed'
      }
    }
    labelField 'IssuedAt'
    seriesField 'Status'
  }
  sort 'name'
  format 'currency'
  currency 'EUR'
  stacked true
}


chart('chart_dd13-chart-billed-by-source') {
  type 'doughnut'
  data {
    datasets {
      dataset {
        field 'billed_sum_pct'
      }
    }
    labelField 'source'
  }
}


chart('chart_dd13-chart-top-10-customers-by-billed') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'Billed'
      }
    }
    labelField 'Customer'
  }
  sort 'largest'
  format 'currency'
  currency 'EUR'
}
