chart('chart_dd18-chart-headcount-over-time') {
  type 'line'
  data {
    datasets {
      dataset {
        field 'headcount'
      }
    }
    labelField 'month'
  }
}


chart('chart_dd18-chart-attrition-by-department') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'attrition_pct'
        label 'Attrition % a year'
      }
    }
    labelField 'department'
  }
}


chart('chart_dd18-chart-boxplot-salary-by-level') {
  type 'boxplot'
  data {
    datasets {
      dataset {
        field 'base_salary_annual'
        label 'Base salary'
      }
    }
    labelField 'level_and_side'
  }
  currency 'EUR'
}


chart('chart_dd18-chart-tenure-bins') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'people'
      }
    }
    labelField 'tenure'
  }
}
