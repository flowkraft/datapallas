chart('chart_dd05-chart-rating-vs-units') {
  type 'scatter'
  data {
    datasets {
      dataset {
        field 'units'
        label 'Units sold'
      }
    }
    labelField 'rating'
  }
}


chart('chart_dd05-chart-discount-vs-return-rate') {
  type 'bubble'
  data {
    datasets {
      dataset {
        field 'return_rate_pct'
      }
    }
    labelField 'discount_pct'
  }
  bubbleSizeField 'revenue'
}


chart('chart_dd05-chart-top-n-by-margin') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'gross_margin_sum'
        label 'Gross margin'
      }
    }
    labelField 'product_name'
  }
}


chart('chart_dd05-chart-bottom-n-by-margin') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'gross_margin_sum'
        label 'Gross margin'
      }
    }
    labelField 'product_name'
  }
}
