chart('chart_dd19-chart-space-used-by-warehouse') {
  type 'bar'
  options {
    scales {
      y {
        suggestedMax 100
      }
    }
  }
  data {
    labelField 'warehouse'
    datasets {
      dataset {
        field 'capacity_pct'
        label '% of capacity'
      }
    }
  }
}


chart('chart_dd19-chart-slow-movers-by-value') {
  type 'row'
  currency 'EUR'
  data {
    labelField 'product'
    datasets {
      dataset {
        field 'stuck_value'
        label 'Value stuck'
      }
    }
  }
}
