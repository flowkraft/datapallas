chart('chart_dd22-chart-boxplot-resolution-hours-by-channel') {
  type 'boxplot'
  data {
    datasets {
      dataset {
        field 'resolution_hours'
        label 'Hours to resolve'
      }
    }
    labelField 'channel'
  }
}


chart('chart_dd22-chart-csat-by-channel') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'AvgCsat'
        label 'CSAT'
      }
    }
    labelField 'Channel'
  }
  sort 'largest'
  format 'number'
}
