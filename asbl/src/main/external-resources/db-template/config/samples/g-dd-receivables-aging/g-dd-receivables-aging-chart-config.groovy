chart('chart_dd14-chart-aging-buckets') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'owed'
      }
    }
    labelField 'bucket'
  }
  currency 'EUR'
}


chart('chart_dd14-chart-aging-by-segment') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'owed'
      }
    }
    labelField 'bucket'
    seriesField 'segment'
  }
  stacked true
  currency 'EUR'
}


chart('chart_dd14-chart-top-10-overdue-customers') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'owed'
      }
    }
    labelField 'customer'
  }
  currency 'EUR'
}
