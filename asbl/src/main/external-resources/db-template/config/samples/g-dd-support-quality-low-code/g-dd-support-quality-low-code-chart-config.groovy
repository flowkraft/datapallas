chart('chart_dd22-chart-boxplot-resolution-hours-by-channel') {
  type 'boxplot'
  data {
    labelField 'channel'
    datasets {
      dataset {
        field 'resolution_hours'
        label 'Hours to resolve'
      }
    }
  }
}


chart('chart_dd22-chart-csat-by-channel') {
  type 'bar'
  options {
    scales {
      y {
        suggestedMin 3
        suggestedMax 5
      }
    }
  }
  data {
    labelField 'Channel'
    datasets {
      dataset {
        field 'AvgCsat'
        label 'CSAT'
      }
    }
  }
}
