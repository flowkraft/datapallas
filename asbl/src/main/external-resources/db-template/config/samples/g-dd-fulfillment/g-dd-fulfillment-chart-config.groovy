chart('chart_dd20-chart-late-by-carrier') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'late_avg'
        label 'Late %'
      }
    }
    labelField 'carrier'
  }
}


chart('chart_dd20-chart-boxplot-delivery-days-by-carrier') {
  type 'boxplot'
  data {
    datasets {
      dataset {
        field 'days_to_deliver'
      }
    }
    labelField 'carrier'
  }
  sort 'largest'
}
