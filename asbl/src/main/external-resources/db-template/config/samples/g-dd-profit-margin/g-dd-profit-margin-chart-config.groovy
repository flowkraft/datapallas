chart('chart_dd16-chart-revenue-and-margin-per-month') {
  type 'combo'
  currency 'EUR'
  data {
    labelField 'month'
    datasets {
      dataset {
        field 'revenue'
        label 'Revenue'
      }
      dataset {
        field 'margin_pct'
        label 'Margin %'
        yAxisID 'y1'
      }
    }
  }
}


chart('chart_dd16-chart-waterfall-list-price-to-gross-profit') {
  type 'waterfall'
  currency 'EUR'
  total 'Gross profit'
  data {
    labelField 'step'
    datasets {
      dataset {
        field 'amount'
        label 'From list price to gross profit'
      }
    }
  }
}
