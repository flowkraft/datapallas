chart('chart_dd05-chart-rating-vs-units') {
  type 'scatter'
  data {
    labelField 'rating'
    datasets {
      dataset {
        field 'units'
        label 'Units sold'
      }
    }
  }
}


chart('chart_dd05-chart-discount-vs-return-rate') {
  type 'bubble'
  currency 'EUR'
  bubbleSizeField 'revenue'
  data {
    labelField 'discount_pct'
    datasets {
      dataset {
        field 'return_rate_pct'
        label 'Return rate %'
      }
    }
  }
}


chart('chart_dd05-chart-top-n-by-margin') {
  type 'row'
  currency 'EUR'
  data {
    labelField 'product'
    datasets {
      dataset {
        field 'gross_margin'
        label 'Gross margin'
      }
    }
  }
}


chart('chart_dd05-chart-bottom-n-by-margin') {
  type 'row'
  currency 'EUR'
  data {
    labelField 'product'
    datasets {
      dataset {
        field 'gross_margin'
        label 'Gross margin'
      }
    }
  }
}
