chart('chart_dd14-chart-aging-buckets') {
  type 'bar'
  currency 'EUR'
  data {
    labelField 'bucket'
    datasets {
      dataset {
        field 'owed'
        label 'Owed'
      }
    }
  }
}


chart('chart_dd14-chart-aging-by-segment') {
  type 'bar'
  currency 'EUR'
  stacked true
  data {
    labelField 'bucket'
    seriesField 'segment'
    datasets {
      dataset {
        field 'owed'
        label 'Owed'
      }
    }
  }
}


chart('chart_dd14-chart-top-10-overdue-customers') {
  type 'row'
  currency 'EUR'
  data {
    labelField 'customer'
    datasets {
      dataset {
        field 'owed'
        label 'Owed'
      }
    }
  }
}
