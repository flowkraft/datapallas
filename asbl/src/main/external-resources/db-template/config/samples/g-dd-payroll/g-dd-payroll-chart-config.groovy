chart('chart_dd17-chart-cost-per-month-by-department') {
  type 'bar'
  currency 'EUR'
  stacked true
  data {
    labelField 'month'
    seriesField 'department'
    datasets {
      dataset {
        field 'total_cost'
        label 'Cost'
      }
    }
  }
}


chart('chart_dd17-chart-cost-components') {
  type 'doughnut'
  currency 'EUR'
  data {
    labelField 'component'
    datasets {
      dataset {
        field 'amount'
        label 'Amount'
      }
    }
  }
}


chart('chart_dd17-chart-warehouse-overtime-hours') {
  type 'line'
  data {
    labelField 'month'
    datasets {
      dataset {
        field 'overtime_hours'
        label 'Overtime hours'
      }
    }
  }
}
