chart('chart_dd16-chart-revenue-and-margin-per-month') {
  type 'combo'
  data {
    datasets {
      dataset {
        field 'revenue'
      }
      dataset {
        field 'margin_pct'
        yAxisID 'y1'
      }
    }
    labelField 'month'
  }
  currency 'EUR'
}


chart('chart_dd16-chart-waterfall-list-price-to-gross-profit') {
  type 'waterfall'
  data {
    datasets {
      dataset {
        field 'amount'
      }
    }
    labelField 'step'
  }
  currency 'EUR'
}
