chart('chart_dd17-chart-cost-per-month-by-department') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'total_cost'
      }
    }
    labelField 'month'
    seriesField 'department'
  }
  currency 'EUR'
  stacked true
}


chart('chart_dd17-chart-cost-components') {
  type 'doughnut'
  data {
    datasets {
      dataset {
        field 'amount'
      }
    }
    labelField 'component'
  }
  currency 'EUR'
}


chart('chart_dd17-chart-warehouse-overtime-hours') {
  type 'line'
  data {
    datasets {
      dataset {
        field 'overtime_hours'
      }
    }
    labelField 'month'
  }
}
