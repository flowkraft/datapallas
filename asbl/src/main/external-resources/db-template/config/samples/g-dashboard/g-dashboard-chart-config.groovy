// Only what a chart cannot know by itself. Its colors, its legend, its axes and the way it writes money come from the
// page: the theme, the number of its series and the currency the dashboard says once (data-currency in the template).

chart('revenueTrend') {
  type 'line'
  data {
    labelField 'month'
    datasets {
      dataset { field 'revenue'; label 'Revenue' }
    }
  }
  decimals 0
}

chart('revenueByCategory') {
  type 'doughnut'
  data {
    labelField 'category'
    datasets {
      dataset { field 'revenue'; label 'Revenue' }
    }
  }
  decimals 0
}
