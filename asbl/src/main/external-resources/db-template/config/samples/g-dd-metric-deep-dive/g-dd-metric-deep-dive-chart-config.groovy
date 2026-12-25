chart('chart_dd24-chart-metric-over-time') {
  type 'line'
  data {
    datasets {
      dataset {
        field 'value'
        label 'Per month'
      }
    }
    labelField 'month'
  }
}


chart('chart_dd24-chart-what-it-is-made-of') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'value'
        label 'Year to date'
      }
    }
    labelField 'made_of'
  }
}


chart('chart_dd24-chart-by-month-of-year') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'value'
        label 'All years together'
      }
    }
    labelField 'month_of_year'
  }
}


chart('chart_dd24-chart-by-country-top-10') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'value'
        label 'Year to date'
      }
    }
    labelField 'country'
  }
}
