chart('chart_dd19-chart-space-used-by-warehouse') {
  type 'bar'
  data {
    datasets {
      dataset {
        field 'capacity_pct'
        label '% of capacity'
      }
    }
    labelField 'warehouse'
  }
  options {
    scales {
      y {
        max 100
      }
    }
  }
}


chart('chart_dd19-chart-slow-movers-by-value') {
  type 'row'
  data {
    datasets {
      dataset {
        field 'stuck_value'
        label 'Value stuck'
      }
    }
    labelField 'product'
  }
  currency 'EUR'
}
