chart('chart_dd18-chart-headcount-over-time') {
  type 'line'
  data {
    labelField 'month'
    datasets {
      dataset {
        field 'headcount'
        label 'Headcount'
      }
    }
  }
}


chart('chart_dd18-chart-attrition-by-department') {
  type 'row'
  data {
    labelField 'department'
    datasets {
      dataset {
        field 'attrition_pct'
        label 'Attrition % a year'
      }
    }
  }
}


chart('chart_dd18-chart-boxplot-salary-by-level') {
  type 'boxplot'
  currency 'EUR'
  data {
    labelField 'level_and_side'
    datasets {
      dataset {
        field 'base_salary_annual'
        label 'Base salary'
      }
    }
  }
}


chart('chart_dd18-chart-tenure-bins') {
  type 'bar'
  data {
    labelField 'tenure'
    datasets {
      dataset {
        field 'people'
        label 'People'
      }
    }
  }
}
