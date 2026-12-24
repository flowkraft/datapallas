chart('chart_dd20-chart-late-by-carrier') {
  type 'bar'
  data {
    labelField 'carrier'
    datasets {
      dataset {
        field 'late_pct'
        label 'Late %'
      }
    }
  }
}


chart('chart_dd20-chart-boxplot-delivery-days-by-carrier') {
  type 'boxplot'
  data {
    labelField 'carrier'
    datasets {
      dataset {
        field 'delivery_days'
        label 'Days to deliver'
      }
    }
  }
}
