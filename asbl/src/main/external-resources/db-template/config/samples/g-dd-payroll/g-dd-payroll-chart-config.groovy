chart('chart_dd17-chart-cost-per-month-by-department') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'cost_sum'
      }
    }
    labelField 'period_month'
    seriesField 'department_name'
  }
  sort 'name'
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
}


chart('chart_dd17-chart-warehouse-overtime-hours') {
  type 'line'
  data {
    datasets {
      dataset {
        field 'overtime_hours_sum'
        label 'Overtime hours'
      }
    }
    labelField 'period_month'
  }
  sort 'name'
}
