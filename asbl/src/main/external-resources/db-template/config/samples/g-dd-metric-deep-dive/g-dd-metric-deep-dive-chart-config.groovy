chart('chart_dd24-chart-metric-over-time') {
  type 'line'
  data {
    labelField 'month'
    datasets {
      dataset {
        field 'value'
        label 'Per month'
      }
    }
  }
}


chart('chart_dd24-chart-what-it-is-made-of') {
  type 'row'
  data {
    labelField 'made_of'
    datasets {
      dataset {
        field 'value'
        label 'Year to date'
      }
    }
  }
}


chart('chart_dd24-chart-by-month-of-year') {
  type 'bar'
  data {
    labelField 'month_of_year'
    datasets {
      dataset {
        field 'value'
        label 'All years together'
      }
    }
  }
}


chart('chart_dd24-chart-by-country-top-10') {
  type 'row'
  data {
    labelField 'country'
    datasets {
      dataset {
        field 'value'
        label 'Year to date'
      }
    }
  }
}
